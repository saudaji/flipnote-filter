// FLIP · ESTUDIO al tacto: cómo se toca CAPAS.
//
// En los dos tamaños (teléfono y computadora):
//   · lo que se ve es lo que se toca: tocar una estampilla de ETIQUETA o un trazo de TRAZO lo elige (contorno y
//     agarraderas), arrastrar lo mueve, pellizcar (o tirar de una esquina) lo escala y lo gira, tocar fuera lo
//     suelta; dos toques editan su contenido (el texto de la etiqueta ahí mismo, o entrar a dibujar);
//   · DESHACER y REHACER para todo (añadir, quitar, ordenar, apagar, mover, cada mando, cada trazo, la fuente),
//     siempre a la vista sobre el lienzo;
//   · PANTALLA COMPLETA: el lienzo a toda la pantalla, con lo mínimo encima (pincel, color, grosor, deshacer, salir);
//   · al entrar vacío, las dos primeras acciones a la vista (FOTO, DIBUJAR); la foto o el video de fuente se
//     guardan en el aparato y vuelven al abrir.
// Solo en el teléfono (ancho de hasta 767 px, o el teléfono en horizontal): menos teclas. El lienzo ocupa lo que
// dejan la barra de arriba y el pupitre; debajo, una tira de miniaturas reales (la fuente, cada capa con lo que
// lleva hecho hasta ella, y «+»). Tocar una miniatura elige su capa y sube sus mandos en una hoja; «+» enseña
// lo que se puede añadir, cada cosa con su miniatura; la fuente, igual. Arrastrar una miniatura la reordena.
// Dibujar en el teléfono es a pantalla completa. En la computadora la consola de siempre se queda como está.
const flipEstudio = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const MOVIL = matchMedia('(max-width: 767px), (orientation: landscape) and (max-height: 540px)');
  const movil = () => MOVIL.matches;
  const enEdit = () => { try { return activeTab === 'edit'; } catch (_) { return false; } };
  const steps = () => { try { return editSteps; } catch (_) { return []; } };
  const engines = () => (typeof FLIP_STEP_ENGINES !== 'undefined' ? FLIP_STEP_ENGINES : {});   // (const global: no vive en window)
  const KIND = { cam: 'fam', glitch: 'glitch', ascii: 'ascii', flowblob: 'flow', trazo: 'trazo', etiqueta: 'etiqueta', textura: 'textura' };
  const TAU = Math.PI * 2;
  const HIST_MAX = 60;

  const E = {
    sel: null, obj: null,            // la capa elegida (el objeto de editSteps) y lo elegido dentro de ella
    hoja: '',                        // teléfono: '' | 'capa' | 'mas' | 'fuente'
    pleno: false,                    // pantalla completa
    g: null,                         // el gesto en curso sobre el lienzo
    tap: null,                       // el último toque (para el doble toque)
    hist: { past: [], future: [], present: null, sig: '' },
    aplicando: 0, pend: 0, pendTxt: 0,
    fileRev: 0, files: new Map(),    // las fuentes de archivo que DESHACER puede devolver
    mini: { at: 0, idx: [], src: null, tiles: new WeakMap() },
    cost: { n: 0, sum: 0, max: 0 },
    texto: null,
  };

  // ── Utilidades del lienzo ────────────────────────────────────────────────────
  const canvas = () => $('editCanvas');
  const area = () => $('editArea');
  function geo() {                                    // el lienzo: su caja en pantalla y su medida en píxeles
    const c = canvas(), a = area();
    if (!c || !a) return null;
    const r = c.getBoundingClientRect(), ar = a.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { r, ar, W: c.width, H: c.height, k: r.width / c.width, S: Math.min(c.width, c.height) };
  }
  const toPx = (g, e) => [(e.clientX - g.r.left) / g.k, (e.clientY - g.r.top) / g.k];   // de la pantalla al lienzo
  const stepIndex = st => steps().indexOf(st);
  const escapar = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  function nombre(st) {
    if (!st) return '';
    if (st.engine === 'cam') { const cfg = typeof CAM_FAMILIES !== 'undefined' && CAM_FAMILIES[st.family || camFamily]; return (cfg && (cfg.displayLabel || cfg.label)) || 'CÁMARA'; }
    return ({ glitch: 'GLITCH', ascii: 'ASCII', flowblob: 'FLOW', trazo: 'TRAZO', etiqueta: 'ETIQUETA', textura: 'TEXTURA' })[st.engine] || String(st.engine).toUpperCase();
  }
  const FUENTES = { cam: 'CÁMARA', photo: 'FOTO', video: 'VIDEO', audio: 'SONIDO', sono: 'SONO', wmp: 'WMP' };

  // ── La estampilla de ETIQUETA: su caja (y su giro) en píxeles del lienzo ─────────
  function etqCaja(st, W, H) {
    if (!window.flipEtiqueta) return null;
    const p = st.params || {}, R = flipEtiqueta.geometry(W, H, p.formato || 'VERTICAL'), xf = st.xf || { x: 0, y: 0, s: 1, r: 0 };
    return { cx: R.x + R.w / 2 + xf.x * W, cy: R.y + R.h / 2 + xf.y * H, w: R.w * xf.s, h: R.h * xf.s, r: xf.r || 0, R };
  }
  function dentro(c, x, y, pad) {
    const dx = x - c.cx, dy = y - c.cy, cs = Math.cos(-c.r), sn = Math.sin(-c.r);
    const lx = dx * cs - dy * sn, ly = dx * sn + dy * cs;
    return Math.abs(lx) <= c.w / 2 + pad && Math.abs(ly) <= c.h / 2 + pad;
  }
  // Un trazo: su caja (sin giro: el giro va metido en sus puntos) en píxeles del lienzo.
  function trazoCaja(st, sid, W, H) {
    const t = window.flipTrazo && flipTrazo.tacto;
    const b = t && st.params && st.params.id ? t.box(st.params.id, sid) : null;
    if (!b) return null;
    const S = Math.min(W, H);
    return { cx: W / 2 + (b[0] + b[2]) / 2 * S, cy: H / 2 + (b[1] + b[3]) / 2 * S, w: (b[2] - b[0]) * S, h: (b[3] - b[1]) * S, r: 0 };
  }
  function cajaDe(sel, g) {
    if (!sel || !sel.st || !g) return null;
    if (sel.kind === 'etiqueta') return etqCaja(sel.st, g.W, g.H);
    if (sel.kind === 'trazo') return trazoCaja(sel.st, sel.sid, g.W, g.H);
    return null;
  }
  // Lo que hay bajo el dedo, de la capa de arriba a la de abajo (solo las encendidas).
  function tocado(x, y, g) {
    const list = steps(), pad = 14 / g.k;
    for (let i = list.length - 1; i >= 0; i--) {
      const st = list[i];
      if (!st || !st.on) continue;
      if (st.engine === 'etiqueta') { const c = etqCaja(st, g.W, g.H); if (c && dentro(c, x, y, pad * 0.5)) return { st, kind: 'etiqueta' }; }
      else if (st.engine === 'trazo' && window.flipTrazo && flipTrazo.tacto && st.params && st.params.id) {
        const id = st.params.id, nx = (x - g.W / 2) / g.S, ny = (y - g.H / 2) / g.S;
        let sid = flipTrazo.tacto.hit(id, nx, ny);
        if (!sid) {   // (al dedo le cuesta acertar a un hilo fino: se acepta cerca de su caja)
          const list2 = flipTrazo.strokes(id);
          for (let k = list2.length - 1; k >= 0 && !sid; k--) { const c = trazoCaja(st, list2[k].id, g.W, g.H); if (c && dentro(c, x, y, pad)) sid = list2[k].id; }
        }
        if (sid) return { st, kind: 'trazo', sid };
      }
    }
    return null;
  }

  // ── Elementos propios ────────────────────────────────────────────────────────
  const ICON = {
    deshacer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7 4 12l5 5M4.5 12H15a5 5 0 0 1 0 10h-2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    rehacer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 7 5 5-5 5M19.5 12H9a5 5 0 0 0 0 10h2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    pleno: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    lapiz: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-5L16 4l4 4L9 19zM14 6l4 4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/></svg>',
  };
  let flota, marco, vacio, tira, texto;
  function build() {
    const a = area();
    if (!a || flota) return;
    flota = document.createElement('div');
    flota.id = 'estudioFlota';
    flota.innerHTML =
      `<div class="es-izq"><button type="button" class="es-chip es-ico" id="estudioSalir" aria-label="Salir de pantalla completa">SALIR</button>` +
      `<button type="button" class="es-chip es-ico" id="estudioDeshacer" aria-label="Deshacer" disabled>${ICON.deshacer}</button>` +
      `<button type="button" class="es-chip es-ico" id="estudioRehacer" aria-label="Rehacer" disabled>${ICON.rehacer}</button></div>` +
      `<div class="es-der"><button type="button" class="es-chip" id="estudioDibujar" aria-pressed="false">${ICON.lapiz}<span>DIBUJAR</span></button>` +
      `<button type="button" class="es-chip es-ico" id="estudioPleno" aria-label="Pantalla completa">${ICON.pleno}</button></div>`;
    a.appendChild(flota);
    marco = document.createElement('div');
    marco.id = 'estudioMarco';
    marco.innerHTML = ['nw', 'ne', 'se', 'sw'].map(k => `<i class="es-asa" data-asa="${k}"></i>`).join('');
    a.appendChild(marco);
    vacio = document.createElement('div');
    vacio.id = 'estudioVacio';
    vacio.innerHTML = `<button type="button" class="es-chip es-grande" data-es="foto">FOTO</button><button type="button" class="es-chip es-grande" data-es="dibujar">${ICON.lapiz}<span>DIBUJAR</span></button>`;
    a.appendChild(vacio);
    texto = document.createElement('div');
    texto.id = 'estudioTexto';
    texto.hidden = true;
    a.appendChild(texto);
    tira = document.createElement('div');
    tira.id = 'estudioTira';
    tira.setAttribute('role', 'list');
    document.body.appendChild(tira);
    const hud = $('editHUD');
    if (hud && !hud.querySelector('.es-asa-hoja')) { const h = document.createElement('i'); h.className = 'es-asa-hoja'; hud.insertBefore(h, hud.firstChild); }
    // la tarjeta VENTANA (la cámara, o lo de abajo, dentro de una ventana) junto a las demás de «+»
    const row = document.querySelector('#editHUD .edit-add-row');
    if (row && !$('btnEditAddVentana')) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'edit-add-btn'; b.id = 'btnEditAddVentana'; b.textContent = '+ CAPA VENTANA';
      row.appendChild(b);
      b.addEventListener('click', addVentana);
    }
    wire();
    style();
  }

  // ── Estilos ─────────────────────────────────────────────────────────────────
  function style() {
    if ($('estudioTactoCss')) return;
    const css = document.createElement('style');
    css.id = 'estudioTactoCss';
    const F = 'var(--si-fuente, var(--font-ui, system-ui, sans-serif))';
    css.textContent = `
body[data-tab="edit"] #editArea { touch-action: none; }
#estudioFlota { position:absolute; left:8px; right:8px; top:8px; display:flex; justify-content:space-between; align-items:flex-start; pointer-events:none; z-index:4; }
#estudioFlota > div { display:flex; gap:6px; pointer-events:auto; }
.es-chip { box-sizing:border-box; min-width:40px; height:40px; padding:0 12px; border:0; border-radius:999px; display:inline-flex; align-items:center; justify-content:center; gap:6px;
  background:rgba(22,24,18,.66); color:#f6f1e3; font:800 11px/1 ${F}; letter-spacing:.06em; cursor:pointer; -webkit-tap-highlight-color:transparent; }
.es-chip svg { width:20px; height:20px; display:block; }
.es-chip.es-ico { padding:0; width:40px; }
.es-chip:disabled { opacity:.32; cursor:default; }
.es-chip:active:not(:disabled) { transform:scale(.94); }
.es-chip.es-on, .es-chip[aria-pressed="true"] { background:var(--si-acento, #008048); color:var(--si-sobre-acento, #fff5e4); }
:is(#estudioFlota, #estudioVacio) [hidden] { display:none !important; }
#estudioSalir { display:none; width:auto; padding:0 14px; }
body.es-pleno #estudioSalir { display:inline-flex; }
body.es-pleno #estudioPleno { display:none; }
#estudioMarco { position:absolute; left:0; top:0; display:none; pointer-events:none; z-index:3; border:1.5px solid #fff; box-shadow:0 0 0 1px rgba(0,0,0,.55), inset 0 0 0 1px rgba(0,0,0,.35); transform-origin:50% 50%; }
#estudioMarco.es-ver { display:block; }
#estudioMarco .es-asa { position:absolute; width:22px; height:22px; margin:-11px 0 0 -11px; border-radius:50%; background:#fff; box-shadow:0 0 0 1.5px rgba(0,0,0,.6); pointer-events:auto; touch-action:none; }
#estudioMarco .es-asa[data-asa="nw"] { left:0; top:0; } #estudioMarco .es-asa[data-asa="ne"] { left:100%; top:0; }
#estudioMarco .es-asa[data-asa="se"] { left:100%; top:100%; } #estudioMarco .es-asa[data-asa="sw"] { left:0; top:100%; }
#estudioVacio { position:absolute; left:0; right:0; bottom:18px; display:none; justify-content:center; gap:10px; z-index:4; pointer-events:none; }
#estudioVacio.es-ver { display:flex; }
#estudioVacio .es-chip { pointer-events:auto; }
.es-chip.es-grande { height:48px; padding:0 20px; font-size:13px; background:var(--si-acento, #008048); color:var(--si-sobre-acento, #fff5e4); box-shadow:0 4px 14px rgba(0,0,0,.25); }
#estudioDibujar { display:none; }
body.es-pleno #estudioDibujar { display:inline-flex; }
body.es-dibujando #estudioDibujar span::before { content:'LISTO'; }
body.es-dibujando #estudioDibujar span { font-size:0; }
body.es-dibujando #estudioDibujar span::before { font-size:11px; }
body.es-gesto #estudioFlota { opacity:.18; transition:opacity .12s; }
#estudioTexto { position:absolute; z-index:5; }
#estudioTexto :is(input, textarea) { box-sizing:border-box; width:100%; margin:0; padding:10px 12px; border:0; border-radius:14px; outline:none; resize:none;
  background:rgba(250,246,236,.97); color:#20261a; font:700 16px/1.3 ${F}; letter-spacing:.02em; box-shadow:0 0 0 2px var(--si-acento, #008048), 0 8px 24px rgba(0,0,0,.35); }
/* ── Teléfono ── */
#estudioTira { display:none; position:fixed; left:0; right:var(--es-tira-r, 0px); bottom:var(--es-tira-b, 104px); height:var(--es-tira-h, 70px); z-index:20; box-sizing:border-box;
  padding:6px 10px 4px; gap:8px; align-items:flex-start; overflow-x:auto; overflow-y:hidden; scrollbar-width:none; background:var(--si-fondo, #ece6d7); touch-action:pan-x; }
html.es-movil body[data-tab="edit"]:not(.es-pleno) #estudioTira { display:flex; }
.es-tile { flex:0 0 auto; width:50px; display:flex; flex-direction:column; align-items:center; gap:4px; padding:0; border:0; background:none; cursor:pointer; touch-action:none; -webkit-tap-highlight-color:transparent; position:relative; }
.es-tile canvas, .es-tile .es-mas { display:block; width:46px; height:46px; border-radius:11px; background:#15170f; box-shadow:0 0 0 1px rgba(0,0,0,.22); }
.es-tile.es-on canvas { box-shadow:0 0 0 3px var(--si-acento, #008048); }
.es-tile.es-apagada canvas { opacity:.3; }
.es-tile.es-apagada::after { content:''; position:absolute; left:6px; top:22px; width:38px; height:2px; background:var(--si-tinta, #20261a); transform:rotate(-38deg); }
.es-tile span { max-width:56px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font:800 8.5px/1 ${F}; letter-spacing:.05em; color:var(--si-tinta, #20261a); }
.es-tile .es-mas { display:flex; align-items:center; justify-content:center; background:var(--si-acento, #008048); color:var(--si-sobre-acento, #fff5e4); font:600 30px/1 ${F}; }
.es-tile.es-arrastre { z-index:2; opacity:.85; transition:none; }
.es-tile.es-fuente { margin-right:6px; }
.es-tile.es-fuente::before { content:''; position:absolute; right:-8px; top:6px; height:36px; width:1.5px; background:rgba(60,55,40,.22); }
html.es-movil body[data-tab="edit"] #editArea { bottom:calc(var(--es-tira-b, 104px) + var(--es-tira-h, 70px) + var(--es-hoja-h, 0px)) !important; right:var(--es-tira-r, 0px) !important; }
html.es-movil body[data-tab="edit"] #editHUD { display:none !important; bottom:calc(var(--es-tira-b, 104px) + var(--es-tira-h, 70px)) !important; right:var(--es-tira-r, 0px) !important;
  max-height:38vh !important; border-radius:18px 18px 0 0 !important; z-index:19 !important; padding:4px 12px 10px !important; gap:6px !important; }
html.es-movil body[data-tab="edit"] #editHUD[data-hoja]:not([data-hoja=""]) { display:flex !important; }
html.es-movil #editHUD .es-asa-hoja { display:block; align-self:center; flex:0 0 auto; width:38px; height:4px; margin:4px 0 2px; border-radius:2px; background:rgba(60,55,40,.28); }
.es-asa-hoja { display:none; }
html.es-movil #editHUD:not([data-hoja="fuente"]) :is(.edit-source-row, #editAudioSens) { display:none !important; }
html.es-movil #editHUD:not([data-hoja="capa"]):not([data-hoja="dibujo"]) #editLayersList { display:none !important; }
html.es-movil #editHUD:not([data-hoja="mas"]) .edit-add-row { display:none !important; }
html.es-movil #editLayersList > .edit-layer-row:not(.es-elegida) { display:none !important; }
html.es-movil #editLayersList > .edit-layer-row { border:0 !important; padding:2px 0 !important; gap:6px !important; flex-wrap:nowrap; }
html.es-movil #editLayersList > .edit-layer-row .edit-layer-name { flex:1 1 0; min-width:0; font-size:0 !important; }
html.es-movil #editLayersList > .edit-layer-row .edit-layer-name ~ .edit-layer-btn.remove { margin-left:auto; }
html.es-movil #editLayersList > .edit-layer-row button { min-width:40px !important; padding:0 9px !important; font-size:10px !important; }
html.es-movil .trazo-panel :is([data-tz="mover"], [data-tz="deshacer"]) { display:none !important; }
html.es-movil #editHUD .edit-source-row { display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; }
html.es-movil #editHUD .edit-source-row .edit-src-pill { min-height:48px !important; font-size:11px !important; }
html.es-movil #editHUD .edit-add-row { display:grid !important; grid-template-columns:repeat(4, 1fr); gap:8px; }
html.es-movil #editHUD .edit-add-row .edit-add-btn { display:flex; flex-direction:column; align-items:center; gap:5px; min-height:0 !important; height:auto !important; padding:6px 2px 8px !important; font-size:9px !important; }
html.es-movil #editHUD .edit-add-row .edit-add-btn[hidden] { display:none !important; }
.edit-add-btn .es-carta { display:none; }
.es-fila-mini { display:block; flex:0 0 auto; width:40px; height:40px; border-radius:7px; background:#15170f; box-shadow:0 0 0 1px rgba(0,0,0,.2); }
.edit-layer-row.bypassed .es-fila-mini { opacity:.4; }
html.es-movil .edit-add-btn .es-carta { display:block; width:52px; height:52px; border-radius:10px; background:#15170f; }
/* ── Computadora: la consola de siempre, en columna a la derecha; el lienzo, a toda la altura ── */
html:not(.es-movil) body[data-tab="edit"] #editArea { left:0 !important; right:var(--es-panel-w, 392px) !important; bottom:var(--es-tira-b, 104px) !important; }
html[data-consola="cerrada"]:not(.es-movil) body[data-tab="edit"] #editArea { right:0 !important; }
html:not(.es-movil) body[data-tab="edit"] #editHUD { top:var(--shell-top, 52px) !important; bottom:var(--es-tira-b, 104px) !important; left:auto !important; right:0 !important;
  width:var(--es-panel-w, 392px) !important; height:auto !important; max-height:none !important; box-sizing:border-box; padding:10px 12px 14px !important; gap:8px !important;
  border-top:0 !important; border-left:1px solid rgba(90,80,50,.24) !important; box-shadow:-8px 0 16px rgba(70,60,30,.08) !important; }
html:not(.es-movil) #editHUD .edit-source-row { display:grid !important; grid-template-columns:repeat(3, 1fr); gap:6px; }
html:not(.es-movil) #editHUD .edit-add-row { display:grid !important; grid-template-columns:repeat(2, 1fr); gap:6px; }
html:not(.es-movil) #editHUD .edit-add-row .edit-add-btn[hidden] { display:none !important; }
html:not(.es-movil) #editLayersList > .edit-layer-row { gap:5px !important; }
html:not(.es-movil) #editLayersList > .edit-layer-row button { min-width:34px !important; }
html:not(.es-movil) #editHUD .edit-glitch-panel { grid-template-columns:1fr !important; }
#estudioMarco .es-asa[data-asa="nw"], #estudioMarco .es-asa[data-asa="se"] { cursor:nwse-resize; }
#estudioMarco .es-asa[data-asa="ne"], #estudioMarco .es-asa[data-asa="sw"] { cursor:nesw-resize; }
body.es-sobre #editArea, body.es-sobre #editCanvas { cursor:move !important; }
/* ── Pantalla completa (los dos tamaños) ── */
html body[data-tab="edit"].es-pleno #editArea { position:fixed !important; inset:0 0 var(--es-dock-h, 0px) 0 !important; z-index:45 !important; background:#000 !important; }
body.es-pleno :is(#shellTop, #modeDeck, #estudioTira, #barEdit) { visibility:hidden !important; }
body.es-pleno #editCanvas { box-shadow:none !important; border-radius:0 !important; }
body.es-pleno #estudioFlota { top:calc(8px + env(safe-area-inset-top, 0px)); }
html body[data-tab="edit"].es-pleno:not(.es-dibujando) #editHUD { display:none !important; }
html body[data-tab="edit"].es-pleno.es-dibujando #editHUD { display:flex !important; position:fixed !important; left:8px !important; right:8px !important; top:auto !important;
  bottom:calc(8px + env(safe-area-inset-bottom, 0px)) !important; z-index:46 !important; max-height:46vh !important; border-radius:18px !important; padding:4px 10px 8px !important;
  background:rgba(241,236,223,.94) !important; }
html body[data-tab="edit"].es-pleno.es-dibujando #editHUD > :not(#editLayersList) { display:none !important; }
html body[data-tab="edit"].es-pleno.es-dibujando #editHUD #editLayersList { display:flex !important; }
html body[data-tab="edit"].es-pleno.es-dibujando #editLayersList > :not(.trazo-panel) { display:none !important; }
html body[data-tab="edit"].es-pleno.es-dibujando #editLayersList > .trazo-panel { margin:0 !important; padding:4px 0 0 !important; border:0 !important; }
html body.es-pleno.es-dibujando .trazo-panel .trazo-fila { flex-wrap:nowrap !important; overflow-x:auto; scrollbar-width:none; }
html body.es-pleno.es-dibujando .trazo-panel .edit-fam-panel { padding:2px 0 !important; margin:0 0 4px !important; border:0 !important; gap:4px !important; }
html body.es-pleno.es-dibujando .trazo-panel .edit-fam-pill { flex:0 0 auto !important; min-width:58px !important; min-height:34px !important; height:34px !important; }
html body.es-pleno.es-dibujando .trazo-panel .edit-mini-row { min-height:30px !important; margin:0 0 2px !important; }
html body.es-pleno.es-dibujando .trazo-panel .edit-mini-row input[type="range"] { height:30px !important; }
html body.es-pleno.es-dibujando .trazo-panel .trazo-tintas .edit-fam-pill { min-width:34px !important; }
html body.es-pleno.es-gesto #editHUD { opacity:.12 !important; transition:opacity .12s; }
/* ── Teléfono en horizontal: la tira en columna a la izquierda; la hoja y las herramientas, a la derecha ── */
html.es-movil.es-apaisado body[data-tab="edit"]:not(.es-pleno) #estudioTira { left:0; right:auto; top:0; bottom:var(--es-tira-b, 104px); width:66px; height:auto;
  flex-direction:column; align-items:center; overflow-x:hidden; overflow-y:auto; padding:8px 6px; }
html.es-movil.es-apaisado .es-tile.es-fuente { margin:0 0 6px; }
html.es-movil.es-apaisado .es-tile.es-fuente::before { right:auto; left:8px; top:auto; bottom:-5px; width:34px; height:1.5px; }
html.es-movil.es-apaisado body[data-tab="edit"]:not(.es-pleno) #editArea { left:66px !important; bottom:var(--es-tira-b, 104px) !important; right:var(--es-hoja-w, 0px) !important; }
html.es-movil.es-apaisado body[data-tab="edit"]:not(.es-pleno) #editHUD { left:auto !important; right:0 !important; width:300px !important; top:46px !important; bottom:var(--es-tira-b, 104px) !important;
  max-height:none !important; border-radius:18px 0 0 0 !important; }
html.es-movil.es-apaisado #editLayersList > .edit-layer-row { flex-wrap:wrap !important; }
html.es-apaisado body[data-tab="edit"].es-pleno #editArea { inset:0 var(--es-dock-w, 0px) 0 0 !important; }
html.es-apaisado body[data-tab="edit"].es-pleno.es-dibujando #editHUD { left:auto !important; right:8px !important; top:8px !important; bottom:8px !important; width:268px !important; max-height:none !important; }
`;
    document.head.appendChild(css);
  }

  // ── Disposición del teléfono: la tira encima del pupitre (abajo, o a la izquierda de su columna en horizontal) ──
  function medir() {
    document.documentElement.classList.toggle('es-movil', movil());
    const deck = $('modeDeck'), st = document.documentElement.style;
    if (!deck) return;
    const root = { setProperty: (k, v) => { if (st.getPropertyValue(k) !== v) st.setProperty(k, v); } };   // (solo lo que cambia)
    const r = deck.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
    const lado = r.width && r.width < vw * 0.7 && r.height > vh * 0.5;   // pupitre en columna (horizontal)
    root.setProperty('--es-tira-b', lado || !r.height ? '0px' : Math.round(vh - r.top) + 'px');
    root.setProperty('--es-tira-r', lado ? Math.round(vw - r.left) + 'px' : '0px');
    root.setProperty('--es-tira-h', lado ? '64px' : '70px');
    // la hoja abierta (teléfono) y las herramientas de dibujo (pantalla completa) no tapan el lienzo: le quitan sitio
    const apaisado = movil() && vw > vh;
    document.documentElement.classList.toggle('es-apaisado', apaisado);
    const hud = $('editHUD'), vis = hud && enEdit() && getComputedStyle(hud).display !== 'none', hr = vis ? hud.getBoundingClientRect() : null;
    const hv = hr ? Math.round(hr.height) : 0, hw = hr ? Math.round(hr.width) : 0;
    const dib = document.body.classList.contains('es-dibujando');
    root.setProperty('--es-hoja-h', movil() && !E.pleno && !apaisado ? hv + 'px' : '0px');
    root.setProperty('--es-hoja-w', movil() && !E.pleno && apaisado ? hw + 'px' : '0px');
    root.setProperty('--es-dock-h', E.pleno && dib && hv && !apaisado ? hv + 16 + 'px' : '0px');
    root.setProperty('--es-dock-w', E.pleno && dib && hw && apaisado ? hw + 16 + 'px' : '0px');
  }

  // ── La tira de miniaturas (teléfono) ─────────────────────────────────────────
  function tileCanvas(st) {
    let c = E.mini.tiles.get(st);
    if (!c) { c = document.createElement('canvas'); c.width = 92; c.height = 92; E.mini.tiles.set(st, c); }
    return c;
  }
  function srcCanvas() { if (!E.mini.src) { E.mini.src = document.createElement('canvas'); E.mini.src.width = E.mini.src.height = 92; } return E.mini.src; }
  // En la computadora las miniaturas van en las filas de capa de siempre (delante del nombre).
  function miniFilas() {
    const list = $('editLayersList'), s = steps();
    if (!list) return;
    list.querySelectorAll(':scope > .edit-layer-row').forEach((row, i) => {
      const st = s[i];
      if (!st) return;
      const c = tileCanvas(st);
      if (c.parentNode !== row) { c.className = 'es-fila-mini'; row.insertBefore(c, row.querySelector('.edit-layer-name')); }
    });
  }
  function pintarTira() {
    if (!tira || !movil()) return;
    const list = steps(), frag = document.createDocumentFragment();
    const tile = (cls, label, aria, node) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'es-tile ' + cls; b.setAttribute('role', 'listitem'); b.setAttribute('aria-label', aria);
      b.appendChild(node);
      const s = document.createElement('span'); s.textContent = label; b.appendChild(s);
      return b;
    };
    let fuente = 'cam';
    try { fuente = editSource.type; } catch (_) {}
    const f = tile('es-fuente' + (E.hoja === 'fuente' ? ' es-on' : ''), FUENTES[fuente] || 'FUENTE', 'Fuente: ' + (FUENTES[fuente] || fuente), srcCanvas());
    f.dataset.es = 'fuente';
    frag.appendChild(f);
    list.forEach((st, i) => {
      const b = tile((st === E.sel ? 'es-on' : '') + (st.on ? '' : ' es-apagada'), nombre(st), nombre(st) + (st.on ? '' : ' (apagada)'), tileCanvas(st));
      b.dataset.i = String(i);
      frag.appendChild(b);
    });
    let full = false;
    try { full = list.length >= EDIT_MAX_LAYERS; } catch (_) {}
    const mas = document.createElement('i'); mas.className = 'es-mas'; mas.textContent = '+';
    const m = tile('es-masTile' + (E.hoja === 'mas' ? ' es-on' : ''), 'AÑADIR', 'Añadir', mas);
    m.dataset.es = 'mas'; m.id = 'estudioMas'; m.disabled = full;
    if (full) m.style.opacity = '.35';
    frag.appendChild(m);
    tira.replaceChildren(frag);
  }
  // Las miniaturas se repintan cuatro veces por segundo desde el bucle de CAPAS (el resultado tras cada paso).
  function paso(src, ts) {
    sincVacio();
    if (E.pleno || !enEdit() || ts - E.mini.at < 250) { if (E.marcoSucio) pintarMarco(); return null; }
    const t0 = performance.now();
    E.mini.at = ts;
    if (!movil()) miniFilas();
    const sc = srcCanvas(); fit(sc, src);
    const list = steps(), idx = [];
    list.forEach((st, i) => { if (st.on && engines()[st.engine]) idx.push(i); });
    E.mini.idx = idx;
    pintarMarco();
    E.cost.n++; E.cost.sum += performance.now() - t0;
    return (n, c) => {
      const t1 = performance.now();
      const st = list[idx[n]];
      if (st) fit(tileCanvas(st), c);
      const ms = performance.now() - t1; E.cost.sum += ms; E.cost.max = Math.max(E.cost.max, ms);
    };
  }
  function fit(dst, src) {                                       // cubrir el cuadrado de la miniatura
    const x = dst.getContext('2d'), sw = src.width, sh = src.height;
    if (!sw || !sh) return;
    const k = Math.max(dst.width / sw, dst.height / sh), w = sw * k, h = sh * k;
    x.imageSmoothingEnabled = true;
    x.drawImage(src, (dst.width - w) / 2, (dst.height - h) / 2, w, h);
  }

  // ── Hojas (teléfono): capa elegida, añadir, fuente ───────────────────────────
  function hudHoja() {   // en pantalla completa solo hay hoja mientras se dibuja (las herramientas)
    const hud = $('editHUD');
    if (hud) hud.dataset.hoja = E.pleno ? (document.body.classList.contains('es-dibujando') ? 'dibujo' : '') : E.hoja;
  }
  function hoja(h) {
    E.hoja = h || '';
    hudHoja();
    if (E.hoja === 'mas') cartas();
    pintarTira();
    sincAjustes();
  }
  function sincAjustes() {
    const adj = $('deckAdjust');
    if (adj && movil() && enEdit()) adj.setAttribute('aria-pressed', String(!!E.hoja));
  }
  // Las tarjetas de «+»: cada una con su miniatura, pintada con la fuente de ahora.
  let cartasAt = 0;
  function cartas() {
    const row = document.querySelector('#editHUD .edit-add-row');
    if (!row) return;
    const map = { btnEditAddCam: ['cam', 'CÁMARA'], btnEditAddGlitch: ['glitch', 'GLITCH'], btnEditAddAscii: ['ascii', 'ASCII'], btnEditAddFlow: ['flowblob', 'FLOW'],
      btnEditAddTrazo: ['trazo', 'TRAZO'], btnEditAddEtiqueta: ['etiqueta', 'ETIQUETA'], btnEditAddTextura: ['textura', 'TEXTURA'], btnEditAddVentana: ['ventana', 'VENTANA'] };
    for (const b of row.querySelectorAll('.edit-add-btn')) {
      const m = map[b.id];
      if (!m) continue;
      if (!b.querySelector('.es-carta')) { b.textContent = ''; const c = document.createElement('canvas'); c.className = 'es-carta'; c.width = c.height = 104; b.appendChild(c); const s = document.createElement('span'); s.textContent = m[1]; b.appendChild(s); b.setAttribute('aria-label', 'Añadir ' + m[1]); }
      b.dataset.esKind = m[0];
    }
    const now = performance.now();
    if (now - cartasAt < 1500) return;
    cartasAt = now;
    const base = document.createElement('canvas'); base.width = base.height = 104;
    fit(base, E.mini.src || canvas());
    for (const b of row.querySelectorAll('.edit-add-btn[data-es-kind]')) {
      const c = b.querySelector('.es-carta');
      try { muestra(b.dataset.esKind, base, c); } catch (_) { const x = c.getContext('2d'); x.drawImage(base, 0, 0); }
    }
  }
  function muestra(kind, base, out) {
    const x = out.getContext('2d'), W = out.width, H = out.height;
    x.save(); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, W, H);
    const eng = engines();
    if (kind === 'cam') { const pair = [document.createElement('canvas'), document.createElement('canvas')]; const r = _estudioCadena([{ engine: 'cam', params: { family: camFamily, variant: camVariant } }], base, { w: W, h: H }, null, performance.now(), null, pair); x.drawImage(r, 0, 0, W, H); }
    else if (kind === 'glitch') eng.glitch.renderStep(base, x, { glitch: glitchInicial() }, null, 400);
    else if (kind === 'ascii') eng.ascii.renderStep(base, x, Object.assign(_editDefaultAsciiParams(), { cols: 26 }), null, 0);
    else if (kind === 'flowblob') eng.flowblob.renderStep(base, x, _editDefaultFlowParams(), null, 0);
    else if (kind === 'etiqueta' && window.flipEtiqueta) flipEtiqueta.render(base, x, Object.assign(flipEtiqueta.defaults(), { mesa: 'IMAGEN', seed: 7, xf: { x: 0, y: 0, s: 0.7, r: -0.12 } }));
    else if ((kind === 'trazo' || kind === 'ventana') && window.flipTrazo) {
      const id = '__estudioCarta';
      flipTrazo.tacto.restore(id, []);
      if (kind === 'trazo') flipTrazo.tacto.restore(id, [{ b: 'neon', c: 8, z: 4, s: 3, dx: 0, dy: 0, p: [-0.34, 0.2, -0.2, -0.12, -0.04, 0.16, 0.1, -0.18, 0.26, 0.12, 0.34, -0.06] }]);
      else flipTrazo.tacto.restore(id, [{ b: 'ventana', f: true, c: 9, z: 3, s: 5, dx: 0, dy: 0, p: rectRedondo(0.66, 0.66, 0.12) }]);
      flipTrazo.render(base, x, { id, fondo: kind === 'ventana' }, null, 600);
      flipTrazo.tacto.restore(id, []);
    } else if (kind === 'textura' && window.flipTexturas && eng.textura) {
      const btn = $('btnEditAddTextura');
      eng.textura.renderStep(base, x, flipTexturas.capa.defaults(btn && btn.dataset.esTex ? +btn.dataset.esTex : null), null, 0);
    } else x.drawImage(base, 0, 0, W, H);
    x.restore();
  }
  function glitchInicial() { return Object.assign(_editDefaultGlitchParams(), { chroma: 12, wave: 6 }); }
  function rectRedondo(w, h, r, n = 6) {        // un rectángulo de esquinas redondas, centrado, en lados cortos
    const pts = [], hw = w / 2, hh = h / 2;
    for (const [cx, cy, a0] of [[hw - r, -hh + r, -Math.PI / 2], [hw - r, hh - r, 0], [-hw + r, hh - r, Math.PI / 2], [-hw + r, -hh + r, Math.PI]])
      for (let k = 0; k <= n; k++) { const a = a0 + k / n * Math.PI / 2; pts.push(+(cx + Math.cos(a) * r).toFixed(4), +(cy + Math.sin(a) * r).toFixed(4)); }
    return pts;
  }

  // ── Elegir ───────────────────────────────────────────────────────────────────
  // elegir(capa, { obj, panel }): panel abre sus mandos (en TRAZO, dibujar). Sin capa, suelta.
  function elegir(st, o = {}) {
    const i = st ? stepIndex(st) : -1;
    E.sel = i >= 0 ? st : null;
    E.obj = E.sel && o.obj ? Object.assign({ st }, o.obj) : null;
    let panel = null;
    if (E.sel && o.panel) panel = { i, kind: KIND[st.engine] };
    try { _editExpandedPanel = panel; } catch (_) {}
    setDibujando(!!(panel && panel.kind === 'trazo'));
    if (movil()) hoja(E.sel ? 'capa' : '');
    refrescar();
    pintarMarco();
  }
  function setDibujando(on) {
    document.body.classList.toggle('es-dibujando', on);
    const b = $('estudioDibujar'); if (b) b.setAttribute('aria-pressed', String(on));
    if (on && E.obj) E.obj = null;
    // en el teléfono se dibuja a pantalla completa
    if (on && movil() && !E.pleno) pleno(true);
    hudHoja();
  }
  function refrescar() { E.refrescando = 1; try { if (window._editRefresh) window._editRefresh(); } finally { E.refrescando = 0; } }

  // Lo llama _editRenderLayers: la fila de la capa elegida es la cabeza de su hoja (teléfono) y la tira se repinta.
  function filas(list) {
    if (!flota) build();
    const s = steps();
    let exp = null;
    try { exp = _editExpandedPanel; } catch (_) {}
    if (E.sel && s.indexOf(E.sel) < 0) { E.sel = null; E.obj = null; }
    // (si otro módulo abrió el panel de una capa —TEXTURA desde su galería, el «+» de siempre—, esa queda elegida)
    if (exp && s[exp.i] && s[exp.i] !== E.sel) { E.sel = s[exp.i]; E.obj = null; if (movil() && !E.hoja) E.hoja = 'capa'; }
    const dib = !!(exp && exp.kind === 'trazo' && s[exp.i] && s[exp.i].on);
    if (document.body.classList.contains('es-dibujando') !== dib) { document.body.classList.toggle('es-dibujando', dib); const b = $('estudioDibujar'); if (b) b.setAttribute('aria-pressed', String(dib)); }
    if (dib && movil() && !E.pleno) pleno(true);   // (en el teléfono se dibuja a pantalla completa, se entre por donde se entre)
    if (movil()) {
      const rows = list.querySelectorAll(':scope > .edit-layer-row');
      rows.forEach((row, i) => {
        const st = s[i];
        row.classList.toggle('es-elegida', !!st && st === E.sel);
        const lab = (sel, txt) => { const b = row.querySelector(sel); if (b && b.textContent !== txt) b.textContent = txt; };
        if (st) {
          lab('[data-act="bypass"]', st.on ? 'ENCENDIDA' : 'APAGADA');   // (ficha de estado: se toca para cambiarlo)
          lab('[data-act="up"]', '◀'); lab('[data-act="down"]', '▶'); lab('[data-act="remove"]', 'QUITAR');
          row.querySelectorAll('.edit-layer-cfg').forEach(b => { b.textContent = st.engine === 'trazo' ? (dib ? 'LISTO' : 'DIBUJAR') : 'AJUSTES'; });
          const up = row.querySelector('[data-act="up"]'), dn = row.querySelector('[data-act="down"]');
          if (up) up.setAttribute('aria-label', 'Más atrás'); if (dn) dn.setAttribute('aria-label', 'Más adelante');
        }
      });
      if (E.hoja === 'capa' && !E.sel) E.hoja = '';
      hudHoja();
    }
    if (!movil()) miniFilas();
    sincVacio();
    pintarTira();
    pintarMarco();
  }
  // Vacío: las dos primeras acciones a la vista (con una foto o un video ya puestos, solo DIBUJAR).
  let vacioSig = '';
  function sincVacio() {
    if (!vacio) return;
    let t = 'cam';
    try { t = editSource.type; } catch (_) {}
    const sig = steps().length + ':' + E.pleno + ':' + t;
    if (sig === vacioSig) return;
    vacioSig = sig;
    vacio.classList.toggle('es-ver', !steps().length && !E.pleno);
    const f = vacio.querySelector('[data-es="foto"]');
    if (f) f.hidden = t === 'photo' || t === 'video';
  }

  // ── El contorno con agarraderas ──────────────────────────────────────────────
  function pintarMarco() {
    E.marcoSucio = false;
    if (!marco) return;
    const g = geo(), o = E.obj && document.body.classList.contains('es-dibujando') ? null : E.obj;
    const c = o && enEdit() && E.sel && E.sel.on ? (E.g && E.g.caja ? E.g.caja : cajaDe(o, g)) : null;
    if (!c || !g) { marco.classList.remove('es-ver'); return; }
    const k = g.k, ox = g.r.left - g.ar.left, oy = g.r.top - g.ar.top, pad = 6;
    const w = c.w * k + pad * 2, h = c.h * k + pad * 2;
    marco.style.width = w + 'px'; marco.style.height = h + 'px';
    marco.style.transform = `translate(${ox + c.cx * k - w / 2}px, ${oy + c.cy * k - h / 2}px) rotate(${c.r}rad)`;
    marco.classList.add('es-ver');
  }

  // ── Gestos sobre el lienzo ───────────────────────────────────────────────────
  const ptrs = new Map();
  function pose(o) {                                    // la postura de lo elegido al empezar el gesto
    if (o.kind === 'etiqueta') return { xf: Object.assign({ x: 0, y: 0, s: 1, r: 0 }, o.st.xf) };
    const t = flipTrazo.tacto.pose(o.st.params.id, o.sid);
    return t && { p: t.p.slice(), dx: t.dx, dy: t.dy };
  }
  // Aplica al objeto un movimiento (tx, ty en píxeles del lienzo), una escala k y un giro a, desde su postura inicial.
  function aplicar(g, tx, ty, k, a) {
    const o = g.obj, P = g.pose, geo0 = g.geo;
    if (o.kind === 'etiqueta') {
      const s = Math.max(0.12, Math.min(2.2, P.xf.s * k));
      o.st.xf = { x: P.xf.x + tx / geo0.W, y: P.xf.y + ty / geo0.H, s, r: P.xf.r + a };
      g.caja = etqCaja(o.st, geo0.W, geo0.H);
    } else {
      const S = geo0.S, p0 = P.p;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < p0.length; i += 2) { x0 = Math.min(x0, p0[i]); x1 = Math.max(x1, p0[i]); y0 = Math.min(y0, p0[i + 1]); y1 = Math.max(y1, p0[i + 1]); }
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cs = Math.cos(a) * k, sn = Math.sin(a) * k;
      const p = (k !== 1 || a) ? p0.map((v, i) => (i & 1) ? cy + (p0[i - 1] - cx) * sn + (v - cy) * cs : cx + (v - cx) * cs - (p0[i + 1] - cy) * sn) : null;
      flipTrazo.tacto.set(o.st.params.id, o.sid, { p: p || undefined, dx: P.dx + tx / S, dy: P.dy + ty / S });
      if (g.caja0) g.caja = { cx: g.caja0.cx + tx, cy: g.caja0.cy + ty, w: g.caja0.w * k, h: g.caja0.h * k, r: a };
    }
    pintarMarco();
  }
  function onDown(e) {
    if (!enEdit()) return;
    const asa = e.target.closest && e.target.closest('.es-asa');
    if (e.target.closest && !asa && e.target.closest('#estudioFlota, #estudioVacio, #estudioDock, #estudioTexto')) return;
    if (document.body.classList.contains('es-dibujando')) {           // dibujando: el dedo es de TRAZO
      if (e.isPrimary !== false) document.body.classList.add('es-gesto');
      return;
    }
    const g = geo();
    if (!g) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (E.g && E.g.obj && ptrs.size === 2) {                         // segundo dedo: pellizco
      const [a, b] = [...ptrs.values()];
      E.g.pinch = { d0: Math.hypot(b.x - a.x, b.y - a.y) || 1, a0: Math.atan2(b.y - a.y, b.x - a.x), m0: [(a.x + b.x) / 2, (a.y + b.y) / 2] };
      E.g.pose = pose(E.g.obj); E.g.caja0 = E.g.caja || cajaDe(E.g.obj, E.g.geo); E.g.moved = true;
      e.preventDefault(); e.stopPropagation();
      return;
    }
    if (ptrs.size > 1) return;
    const [x, y] = toPx(g, e);
    let obj = null;
    if (asa && E.obj) obj = E.obj;
    else obj = tocado(x, y, g);
    E.g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), geo: g, obj, asa: asa ? asa.dataset.asa : null, moved: false, pinch: null };
    if (obj) {
      E.g.pose = pose(obj); E.g.caja0 = cajaDe(obj, g); E.g.caja = E.g.caja0;
      const was = E.obj && E.obj.st === obj.st && E.obj.sid === obj.sid;
      if (!was) {
        E.sel = obj.st; E.obj = obj;
        try { if (_editExpandedPanel && steps()[_editExpandedPanel.i] !== obj.st) _editExpandedPanel = null; } catch (_) {}
        pintarMarco();
      }
      document.body.classList.add('es-gesto');
      e.preventDefault(); e.stopPropagation();
      try { (asa || area()).setPointerCapture(e.pointerId); } catch (_) {}
    }
  }
  function onMove(e) {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const G = E.g;
    if (G && !G.obj && e.pointerId === G.id && Math.hypot(e.clientX - G.x0, e.clientY - G.y0) >= 6) G.moved = true;   // (arrastrar en vacío no es un toque: no suelta nada)
    if (!G || !G.obj || !G.pose) return;
    e.preventDefault(); e.stopPropagation();
    const k = G.geo.k;
    if (G.pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x), m = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      aplicar(G, (m[0] - G.pinch.m0[0]) / k, (m[1] - G.pinch.m0[1]) / k, d / G.pinch.d0, ang - G.pinch.a0);
      return;
    }
    if (e.pointerId !== G.id) return;
    const dx = e.clientX - G.x0, dy = e.clientY - G.y0;
    if (!G.moved && Math.hypot(dx, dy) < 6) return;
    G.moved = true;
    if (G.asa && G.caja0) {                                          // una esquina: escala y giro alrededor del centro
      const cx = G.geo.r.left + G.caja0.cx * k, cy = G.geo.r.top + G.caja0.cy * k;
      const v0 = [G.x0 - cx, G.y0 - cy], v = [e.clientX - cx, e.clientY - cy];
      aplicar(G, 0, 0, (Math.hypot(v[0], v[1]) || 1) / (Math.hypot(v0[0], v0[1]) || 1), Math.atan2(v[1], v[0]) - Math.atan2(v0[1], v0[0]));
    } else aplicar(G, dx / k, dy / k, 1, 0);
  }
  function onUp(e) {
    document.body.classList.remove('es-gesto');
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    const G = E.g;
    if (!G) return;
    if (G.pinch && ptrs.size === 1) {                                // queda un dedo: sigue arrastrando desde aquí
      const [rest] = [...ptrs.entries()];
      G.pinch = null; G.id = rest[0]; G.x0 = rest[1].x; G.y0 = rest[1].y; G.pose = pose(G.obj); G.caja0 = cajaDe(G.obj, G.geo); G.caja = G.caja0;
      return;
    }
    if (ptrs.size) return;
    E.g = null;
    if (e.type === 'pointercancel') { if (G.obj && G.moved) terminar(G); return; }
    const tap = !G.moved && performance.now() - G.t0 < 450;
    if (G.obj && G.moved) { terminar(G); return; }
    if (!tap) return;
    // un toque: doble toque sobre lo mismo edita su contenido; uno solo, elige o suelta
    const now = performance.now(), prev = E.tap;
    const same = prev && now - prev.t < 340 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 30 && G.obj && prev.obj && prev.obj.st === G.obj.st && prev.obj.sid === G.obj.sid;
    E.tap = { t: now, x: e.clientX, y: e.clientY, obj: G.obj };
    if (same) { E.tap = null; editarContenido(G.obj, G.geo, toPx(G.geo, e)); return; }
    if (G.obj) {
      E.sel = G.obj.st; E.obj = G.obj;
      if (G.obj.kind === 'trazo') flipTrazo.tacto.front(G.obj.st.params.id, G.obj.sid);
      if (movil()) { try { _editExpandedPanel = null; } catch (_) {} hoja('capa'); refrescar(); }
      else { try { _editExpandedPanel = G.obj.kind === 'trazo' ? null : { i: stepIndex(G.obj.st), kind: KIND[G.obj.st.engine] }; } catch (_) {} refrescar(); }
      pintarMarco();
    } else if (E.obj || E.hoja) {                                    // tocar fuera suelta (y la hoja se va)
      E.obj = null;
      if (movil()) { E.sel = null; try { _editExpandedPanel = null; } catch (_) {} hoja(''); refrescar(); }
      pintarMarco();
    }
  }
  function terminar(G) {
    const o = G.obj;
    if (o.kind === 'trazo') { flipTrazo.tacto.front(o.st.params.id, o.sid); flipTrazo.tacto.commit(); }
    else if (window._editPersist) window._editPersist();
    if (movil() && E.hoja === 'capa') refrescar();   // (la cabeza de la hoja pasa a lo que se movió)
    pintarMarco();
  }

  // ── Dos toques: editar el contenido ──────────────────────────────────────────
  function editarContenido(o, g, at) {
    if (!o) return;
    if (o.kind === 'trazo') { elegir(o.st, { panel: true }); return; }
    if (o.kind === 'etiqueta') abrirTexto(o.st, g, at);
  }
  // El campo de la etiqueta más cercano al toque, en fracciones de la estampilla (de su composición).
  function campoCercano(st, g, at) {
    const p = st.params || {}, L = window.flipEtiqueta && flipEtiqueta.layout(p.formato || 'VERTICAL'), c = etqCaja(st, g.W, g.H);
    if (!L || !c) return 'nombre';
    const dx = at[0] - c.cx, dy = at[1] - c.cy, cs = Math.cos(-c.r), sn = Math.sin(-c.r);
    const fx = 0.5 + (dx * cs - dy * sn) / c.w, fy = 0.5 + (dx * sn + dy * cs) / c.h, asp = c.w / c.h;
    const cand = [];
    if (L.nombre) cand.push(['nombre', L.nombre[0] + L.nombre[3] / 2, L.nombre[1] - L.nombre[2] * 0.3]);
    if (L.numero) cand.push(['numero', L.numero[0] + L.numero[3] / 2, L.numero[1] - L.numero[2] * 0.3]);
    if (L.valor) cand.push(['valor', L.valor[0] - 0.08, L.valor[1] - L.valor[2] * 0.3]);
    if (L.arriba) cand.push(['arriba', L.arriba[0] + 0.2, L.arriba[1] + L.arriba[3] * 1.5]);
    if (L.renglones) cand.push(['renglones', L.renglones[0] + 0.2, L.renglones[1] + L.renglones[3] * 1.5]);
    if (L.lema) cand.push(['lema', L.lema[0] + 0.15, L.lema[1] + L.lema[3]]);
    let best = 'nombre', bd = Infinity;
    for (const [k, x, y] of cand) { const d = Math.hypot((x - fx) * asp, y - fy); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  const MULTI = { arriba: 4, renglones: 4, lema: 3 };
  function abrirTexto(st, g, at) {
    const campo = campoCercano(st, g, at), p = st.params || {};
    const lines = MULTI[campo] || 1;
    texto.innerHTML = lines > 1
      ? `<textarea rows="${lines}" spellcheck="false" data-campo="${campo}" aria-label="Texto de la etiqueta">${escapar(p[campo] || '')}</textarea>`
      : `<input type="text" spellcheck="false" autocomplete="off" enterkeyhint="done" data-campo="${campo}" aria-label="Texto de la etiqueta" value="${escapar(p[campo] || '')}">`;
    const c = etqCaja(st, g.W, g.H), k = g.k, ox = g.r.left - g.ar.left, oy = g.r.top - g.ar.top;
    const w = Math.min(g.ar.width - 24, 340), top = Math.max(8, Math.min(g.ar.height - 140, oy + (c ? c.cy - c.h * 0.35 : g.H * 0.3) * k));
    texto.style.left = Math.max(12, Math.min(g.ar.width - w - 12, ox + (c ? c.cx : g.W / 2) * k - w / 2)) + 'px';
    texto.style.top = top + 'px'; texto.style.width = w + 'px';
    texto.hidden = false;
    E.texto = { st, campo };
    const el = texto.firstChild;
    el.focus();
    try { el.select(); } catch (_) {}
    el.addEventListener('input', () => {
      const s = E.texto && E.texto.st;
      if (!s) return;
      s.params = flipEtiqueta.clamp(Object.assign({}, s.params, { [campo]: el.value }));
      if (window._editPersist) window._editPersist();
    });
    el.addEventListener('keydown', ev => { if (ev.key === 'Enter' && lines === 1) { ev.preventDefault(); el.blur(); } else if (ev.key === 'Escape') el.blur(); ev.stopPropagation(); });
    el.addEventListener('blur', cerrarTexto, { once: true });
  }
  function cerrarTexto() {
    if (!E.texto) return;
    E.texto = null; texto.hidden = true; texto.innerHTML = '';
    commitYa();
  }

  // ── Añadir ───────────────────────────────────────────────────────────────────
  // Lo que pasa justo después de cualquier tecla de «+»: la capa nueva queda elegida y empieza viéndose.
  let antes = null;
  function despuesDeAnadir(btn) {
    const s = steps(), prev = antes;
    antes = null;
    if (!prev || s.length <= prev.n || s[s.length - 1] === prev.last) { if (movil()) hoja(''); return; }
    const st = s[s.length - 1];
    if (st.engine === 'glitch' && JSON.stringify(st.params) === JSON.stringify(_editDefaultGlitchParams())) st.params = glitchInicial();   // (en cero no se vería nada)
    if (st.engine === 'etiqueta' && btn && btn.id === 'btnEditAddEtiqueta' && !st.xf) {
      // pegatina: sobre la imagen, a media medida (en la mesa negra y entera taparía todo)
      st.params = flipEtiqueta.clamp(Object.assign({}, st.params, { mesa: 'IMAGEN' }));
      st.xf = { x: 0, y: 0, s: 0.55, r: 0 };
    }
    // (la capa nueva queda elegida con sus mandos a la vista; la etiqueta, con su contorno: se mueve ya, y en el
    //  teléfono sus mandos esperan en AJUSTES para no quitarle sitio)
    const etq = st.engine === 'etiqueta';
    elegir(st, { panel: !(etq && movil()), obj: etq ? { kind: 'etiqueta' } : null });
    if (window._editPersist) window._editPersist();
  }
  function addVentana() {
    const s = steps();
    let full = true;
    try { full = s.length >= EDIT_MAX_LAYERS; } catch (_) {}
    if (full || !window.flipTrazo) return;
    const id = 't' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
    // (una ventana con la forma del cuadro, al 72 % de ancho y al 52 % de alto, en lados cortos)
    const g = geo(), asp = g ? g.H / g.W : 1;
    const w = asp >= 1 ? 0.72 : 0.72 / asp, h = asp >= 1 ? 0.52 * asp : 0.52;
    flipTrazo.tacto.restore(id, [{ b: 'ventana', f: true, c: 9, z: 3, s: 11, dx: 0, dy: 0, p: rectRedondo(+w.toFixed(3), +h.toFixed(3), 0.07) }]);
    const st = { engine: 'trazo', on: true, params: { id, fondo: true } };
    s.push(st);
    const sid = flipTrazo.strokes(id)[0].id;
    E.sel = st; E.obj = { st, kind: 'trazo', sid };
    try { _editExpandedPanel = null; } catch (_) {}
    if (movil()) hoja('capa');
    if (window._editTrazoRefresh) window._editTrazoRefresh();
    pintarMarco();
  }

  // ── Fuente ───────────────────────────────────────────────────────────────────
  const DB = 'flip-estudio', TIENDA = 'fuente';
  function idb() {
    return new Promise((res, rej) => {
      if (!window.indexedDB) { rej(new Error('sin IndexedDB')); return; }
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { try { r.result.createObjectStore(TIENDA); } catch (_) {} };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('bloqueada'));
    });
  }
  async function guardarFuente(blob, type) {
    if (!blob || blob.size > 400 * 1024 * 1024) return;   // (un video enorme no se guarda: se vuelve a elegir)
    const put = async rec => {
      const db = await idb();
      try { await new Promise((res, rej) => { const tx = db.transaction(TIENDA, 'readwrite'); tx.objectStore(TIENDA).put(rec, 'ultima'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }); }
      finally { db.close(); }
    };
    const base = { type, mime: blob.type, name: blob.name || '', t: Date.now() };
    // (Safari en privado no guarda Blob en IndexedDB: entonces, sus bytes)
    try { await put(Object.assign({ blob }, base)); }
    catch (_) { try { await put(Object.assign({ bytes: await blob.arrayBuffer() }, base)); } catch (__) {} }
  }
  async function leerFuente() {
    try {
      const db = await idb();
      const rec = await new Promise((res, rej) => { const tx = db.transaction(TIENDA, 'readonly'), q = tx.objectStore(TIENDA).get('ultima'); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); });
      db.close();
      if (rec && !rec.blob && rec.bytes) rec.blob = new Blob([rec.bytes], { type: rec.mime || (rec.type === 'video' ? 'video/mp4' : 'image/jpeg') });
      return rec;
    } catch (_) { return null; }
  }
  function registrarArchivo(blob) {
    E.fileRev++;
    E.files.set(E.fileRev, blob);
    for (const k of [...E.files.keys()]) if (k < E.fileRev - 6) E.files.delete(k);
    return E.fileRev;
  }
  // Lo llama index.html cuando la persona elige un archivo de fuente.
  function importado(file, type) {
    registrarArchivo(file);
    guardarFuente(file, type);
    if (movil() && E.hoja === 'fuente') hoja('');
    commitYa();
  }
  let restaurado = false;
  async function restaurarFuente() {
    if (restaurado) return;
    restaurado = true;
    const want = window._editFuenteGuardada;
    if (!want) return;
    delete window._editFuenteGuardada;
    E.aplicando++;
    try {
      const rec = await leerFuente();
      let ok = null;
      if (rec && rec.blob && window._editImportar) ok = await window._editImportar(rec.blob);
      if (ok) registrarArchivo(rec.blob);
      else { const b = $('editSrcCam'); if (b) b.click(); }      // (sin el archivo, la cámara)
    } finally { E.aplicando--; }
    E.hist.present = foto(); E.hist.sig = firma();
    pintarTira();
  }

  // ── DESHACER / REHACER ───────────────────────────────────────────────────────
  const pSerial = new WeakMap(); let pNext = 1;
  const serial = a => { let n = pSerial.get(a); if (!n) { n = pNext++; pSerial.set(a, n); } return n; };
  function trazoIds() { return steps().filter(s => s.engine === 'trazo' && s.params && s.params.id).map(s => s.params.id); }
  function firma() {
    let src = 'cam';
    try { src = editSource.type; } catch (_) {}
    const t = window.flipTrazo && flipTrazo.tacto;
    const tz = t ? trazoIds().map(id => id + '=' + t.snap(id).map(o => serial(o.p) + ',' + o.dx + ',' + o.dy + ',' + o.b + o.c + o.z + (o.f ? 1 : 0) + (o.tx || '')).join(';')).join('|') : '';
    return JSON.stringify([src, (src === 'photo' || src === 'video') ? E.fileRev : 0, steps(), tz]);
  }
  function foto() {
    let src = 'cam';
    try { src = editSource.type; } catch (_) {}
    const t = window.flipTrazo && flipTrazo.tacto, trazo = {};
    if (t) for (const id of trazoIds()) trazo[id] = t.snap(id);
    return { src: { type: src, rev: (src === 'photo' || src === 'video') ? E.fileRev : 0 }, steps: JSON.parse(JSON.stringify(steps())), trazo };
  }
  function commit() {
    E.pend = 0; clearTimeout(E.pendTxt); E.pendTxt = 0;
    if (E.aplicando) return;
    const s = firma();
    if (!E.hist.present) { E.hist.present = foto(); E.hist.sig = s; botones(); return; }
    if (s === E.hist.sig) return;
    E.hist.past.push(E.hist.present);
    if (E.hist.past.length > HIST_MAX) E.hist.past.shift();
    E.hist.present = foto(); E.hist.sig = s; E.hist.future = [];
    botones();
  }
  function commitYa() { clearTimeout(E.pendTxt); E.pendTxt = 0; commit(); }
  // Algo cambió (lo llaman la persistencia de CAPAS y TRAZO): se anota; mientras se escribe o se arrastra un
  // mando, se espera a que pare.
  function cambio() {
    if (E.aplicando) return;
    const a = document.activeElement, escribe = a && a.matches && a.matches('input, textarea') && a.closest('#editHUD, #estudioTexto');
    if (escribe) { clearTimeout(E.pendTxt); E.pendTxt = setTimeout(commit, 700); return; }
    if (E.pend) return;
    E.pend = 1;
    setTimeout(commit, 0);
  }
  function botones() {
    const u = $('estudioDeshacer'), r = $('estudioRehacer');
    if (u) u.disabled = !E.hist.past.length;
    if (r) r.disabled = !E.hist.future.length;
  }
  async function deshacer() { if (E.pendTxt || E.pend) commit(); if (!E.hist.past.length || E.aplicando) return; E.hist.future.push(E.hist.present); await poner(E.hist.past.pop()); }
  async function rehacer() { if (!E.hist.future.length || E.aplicando) return; E.hist.past.push(E.hist.present); await poner(E.hist.future.pop()); }
  async function poner(snap) {
    E.aplicando++;
    try {
      const selI = E.sel ? stepIndex(E.sel) : -1;
      let exp0 = null; try { exp0 = _editExpandedPanel; } catch (_) {}
      const dibujaba = !!(exp0 && exp0.kind === 'trazo');
      if (E.texto) { E.texto = null; texto.hidden = true; texto.innerHTML = ''; }
      editSteps = JSON.parse(JSON.stringify(snap.steps));
      const t = window.flipTrazo && flipTrazo.tacto;
      if (t) for (const [id, list] of Object.entries(snap.trazo)) t.restore(id, list);
      let cur = 'cam';
      try { cur = editSource.type; } catch (_) {}
      const fileNow = (cur === 'photo' || cur === 'video') ? E.fileRev : 0;
      if (snap.src.type !== cur || snap.src.rev !== fileNow) {
        if ((snap.src.type === 'photo' || snap.src.type === 'video') && E.files.get(snap.src.rev) && window._editImportar) {
          if (await window._editImportar(E.files.get(snap.src.rev))) E.fileRev = snap.src.rev;
        } else {
          const b = $({ cam: 'editSrcCam', audio: 'editSrcAudio', sono: 'editSrcSono', wmp: 'editSrcWmp' }[snap.src.type] || 'editSrcCam');
          if (b) b.click();
        }
      }
      const s = steps();
      E.sel = selI >= 0 && s[selI] ? s[selI] : null; E.obj = null;
      // (dibujando, se sigue dibujando en la misma capa si sigue ahí)
      const sigue = dibujaba && E.sel && E.sel.engine === 'trazo' && E.sel.on;
      try { _editExpandedPanel = sigue ? { i: selI, kind: 'trazo' } : null; } catch (_) {}
      document.body.classList.toggle('es-dibujando', !!sigue);
      if (movil()) { E.hoja = E.sel ? 'capa' : ''; hudHoja(); }
      refrescar();
      E.hist.present = snap;
      E.hist.sig = firma();
    } finally { E.aplicando--; }
    botones();
    pintarMarco();
  }

  // ── Pantalla completa ────────────────────────────────────────────────────────
  function pleno(on) {
    on = !!on;
    if (E.pleno === on) return;
    E.pleno = on;
    document.body.classList.toggle('es-pleno', on);
    if (!on) {
      // al salir se deja de dibujar
      let exp = null; try { exp = _editExpandedPanel; } catch (_) {}
      if (exp && exp.kind === 'trazo') { try { _editExpandedPanel = null; } catch (_) {} document.body.classList.remove('es-dibujando'); refrescar(); }
    }
    const hud = $('editHUD'); if (hud) hud.dataset.hoja = on && document.body.classList.contains('es-dibujando') ? 'dibujo' : E.hoja;
    // (en el teléfono, también la del navegador: sin barra de direcciones; si no se puede, la de la app basta)
    const coarse = matchMedia('(pointer: coarse)').matches;
    try {
      if (on && coarse && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
      else if (!on && document.fullscreenElement === document.documentElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    } catch (_) {}
    if (vacio) vacio.classList.toggle('es-ver', !steps().length && !on);
    dispatchEvent(new Event('resize'));
    requestAnimationFrame(pintarMarco);
  }
  function alternarDibujo() {
    const s = steps();
    if (document.body.classList.contains('es-dibujando')) { try { _editExpandedPanel = null; } catch (_) {} setDibujando(false); refrescar(); pintarMarco(); return; }
    // la capa TRAZO elegida, o la de más arriba, o una nueva
    let st = E.sel && E.sel.engine === 'trazo' ? E.sel : null;
    for (let i = s.length - 1; !st && i >= 0; i--) if (s[i].engine === 'trazo' && s[i].on) st = s[i];
    if (st) { elegir(st, { panel: true }); return; }
    const add = $('btnEditAddTrazo');
    if (add && !add.disabled) add.click();   // (lo de después lo hace la hoja: la capa nueva queda elegida y dibujando)
  }

  // ── Cableado ─────────────────────────────────────────────────────────────────
  function wire() {
    const a = area(), hud = $('editHUD');
    a.addEventListener('pointerdown', onDown, true);
    a.addEventListener('pointermove', onMove, true);
    a.addEventListener('pointerup', onUp, true);
    a.addEventListener('pointercancel', onUp, true);
    addEventListener('pointerup', () => document.body.classList.remove('es-gesto'), true);
    $('estudioDeshacer').addEventListener('click', deshacer);
    $('estudioRehacer').addEventListener('click', rehacer);
    $('estudioPleno').addEventListener('click', () => pleno(true));
    $('estudioSalir').addEventListener('click', () => pleno(false));
    $('estudioDibujar').addEventListener('click', alternarDibujo);
    vacio.addEventListener('click', ev => {
      const b = ev.target.closest('[data-es]');
      if (!b) return;
      if (b.dataset.es === 'foto') { const f = $('editFileInput'); if (f) f.click(); }
      else alternarDibujo();
    });
    // la tira: tocar elige; arrastrar reordena
    let tdrag = null;
    tira.addEventListener('pointerdown', ev => {
      const t = ev.target.closest('.es-tile[data-i]');
      if (!t) return;
      tdrag = { t, i: +t.dataset.i, x0: ev.clientX, y0: ev.clientY, on: false, id: ev.pointerId };
    });
    tira.addEventListener('pointermove', ev => {
      if (!tdrag || ev.pointerId !== tdrag.id) return;
      const dx = ev.clientX - tdrag.x0;
      if (!tdrag.on && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(ev.clientY - tdrag.y0)) { tdrag.on = true; tdrag.t.classList.add('es-arrastre'); try { tdrag.t.setPointerCapture(ev.pointerId); } catch (_) {} }
      if (tdrag.on) { ev.preventDefault(); tdrag.t.style.transform = `translateX(${dx}px)`; tdrag.dx = dx; }
    });
    const soltar = ev => {
      const d = tdrag; tdrag = null;
      if (!d || !d.on) return;
      d.t.classList.remove('es-arrastre'); d.t.style.transform = '';
      const step = (d.t.getBoundingClientRect().width || 50) + 8, s = steps();
      const to = Math.max(0, Math.min(s.length - 1, d.i + Math.round((d.dx || 0) / step)));
      ev.preventDefault();
      tira._sinClick = true; setTimeout(() => { tira._sinClick = false; }, 0);   // (el clic que el ratón suelta al acabar el arrastre no elige)
      if (to === d.i) return;
      const st = s.splice(d.i, 1)[0];
      s.splice(to, 0, st);
      let exp = null; try { exp = _editExpandedPanel; } catch (_) {}
      if (exp && exp.i === d.i) { try { _editExpandedPanel = { i: to, kind: exp.kind }; } catch (_) {} }
      else if (exp) { try { _editExpandedPanel = null; } catch (_) {} }
      refrescar();
      cambio();
    };
    tira.addEventListener('pointerup', soltar);
    tira.addEventListener('pointercancel', soltar);
    tira.addEventListener('click', ev => {
      if (tira._sinClick) return;
      const t = ev.target.closest('.es-tile');
      if (!t || t.disabled) return;
      if (t.dataset.es === 'fuente') { hoja(E.hoja === 'fuente' ? '' : 'fuente'); return; }
      if (t.dataset.es === 'mas') { hoja(E.hoja === 'mas' ? '' : 'mas'); return; }
      const st = steps()[+t.dataset.i];
      if (!st) return;
      if (st === E.sel && E.hoja === 'capa' && st.engine !== 'trazo') { elegir(null); return; }   // otro toque: se va
      elegir(st, { panel: true });
    });
    // «+»: antes de que la tecla añada se anota cómo estaba la pila; después, la capa nueva queda elegida
    hud.addEventListener('click', ev => { const b = ev.target.closest('.edit-add-btn'); if (b) antes = { n: steps().length, last: steps()[steps().length - 1] }; }, true);
    hud.addEventListener('click', ev => { const b = ev.target.closest('.edit-add-btn'); if (b && b.id !== 'btnEditAddVentana') despuesDeAnadir(b); });
    // un mando suelto (deslizador) se anota al soltarlo; la fuente elegida cierra su hoja
    hud.addEventListener('change', () => cambio());
    hud.addEventListener('click', ev => {
      const src = ev.target.closest('.edit-src-pill');
      if (src && movil() && !/photo|video/.test(src.dataset.editSrc || '')) setTimeout(() => hoja(''), 0);
    });
    // cerrar la hoja tirando de su asa hacia abajo
    let sw = null;
    hud.addEventListener('pointerdown', ev => { if (movil() && ev.target.closest('.es-asa-hoja')) sw = { y: ev.clientY, id: ev.pointerId }; });
    hud.addEventListener('pointerup', ev => { if (sw && ev.pointerId === sw.id && ev.clientY - sw.y > 30) { elegir(null); hoja(''); } sw = null; });
    // AJUSTES del pupitre (teléfono): abre o cierra los mandos de lo elegido (o «+» si no hay nada)
    document.addEventListener('click', ev => {
      if (!ev.target.closest || !ev.target.closest('#deckAdjust') || !movil() || !enEdit()) return;
      ev.stopPropagation(); ev.preventDefault();
      if (E.hoja) { hoja(''); return; }
      const s = steps();
      if (E.sel) elegir(E.sel, { panel: E.sel.engine !== 'trazo' });
      else if (s.length) elegir(s[s.length - 1], { panel: s[s.length - 1].engine !== 'trazo' });
      else hoja('mas');
    }, true);
    addEventListener('flip-trazo-cambio', () => { if (!E.aplicando) cambio(); });
    // lo anotado de la acción anterior se cierra antes de que empiece la siguiente (aunque lleguen seguidas)
    const cerrar = () => { if (E.pend) commit(); };
    addEventListener('pointerdown', cerrar, true);
    addEventListener('keydown', cerrar, true);
    // teclado (computadora, o un teclado en el teléfono)
    addEventListener('keydown', ev => {
      if (!enEdit() || (ev.target.closest && ev.target.closest('input, textarea, select'))) return;
      const mod = ev.ctrlKey || ev.metaKey, k = ev.key;
      if (mod && (k === 'z' || k === 'Z') && ev.shiftKey || mod && (k === 'y' || k === 'Y')) { ev.preventDefault(); rehacer(); }
      else if (mod && (k === 'z' || k === 'Z')) { ev.preventDefault(); deshacer(); }
      else if (mod && (k === 'd' || k === 'D') && E.obj) { ev.preventDefault(); duplicar(); }
      else if (k === 'Escape') { if (E.texto) return; if (E.obj || (E.sel && !E.pleno)) { E.obj = null; if (movil()) elegir(null); pintarMarco(); } else if (E.pleno) pleno(false); }
      else if ((k === 'Delete' || k === 'Backspace') && E.obj) { ev.preventDefault(); quitarObjeto(); }
      else if ((k === '[' || k === ']') && E.sel) { ev.preventDefault(); const i = stepIndex(E.sel), row = document.querySelector(`#editLayersList [data-act="${k === '[' ? 'up' : 'down'}"][data-i="${i}"]`); if (row && !row.disabled) row.click(); }
      else if (/^Arrow/.test(k) && E.obj) {
        ev.preventDefault();
        const g = geo(); if (!g) return;
        const d = (ev.shiftKey ? 10 : 1) / g.k, dx = k === 'ArrowLeft' ? -d : k === 'ArrowRight' ? d : 0, dy = k === 'ArrowUp' ? -d : k === 'ArrowDown' ? d : 0;
        empujar(dx, dy, 1, 0);
      }
    });
    // la rueda escala lo elegido (con Mayúsculas, lo gira); en un panel táctil, el pellizco llega como rueda con Ctrl
    area().addEventListener('wheel', ev => {
      if (!enEdit() || !E.obj || document.body.classList.contains('es-dibujando')) return;
      ev.preventDefault();
      if (ev.shiftKey) empujar(0, 0, 1, (ev.deltaY || ev.deltaX) * 0.004);
      else empujar(0, 0, Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015)), 0);
    }, { passive: false });
    // el cursor dice qué se toca: mover sobre un objeto
    area().addEventListener('pointermove', ev => {
      if (ev.pointerType !== 'mouse' || E.g || ptrs.size || document.body.classList.contains('es-dibujando')) { document.body.classList.remove('es-sobre'); return; }
      const g = geo(); if (!g) return;
      const [x, y] = toPx(g, ev);
      document.body.classList.toggle('es-sobre', !!(x >= 0 && y >= 0 && x <= g.W && y <= g.H && tocado(x, y, g)));
    });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && E.pleno && matchMedia('(pointer: coarse)').matches) pleno(false); });
    // (en el cuadro siguiente: medir cambia tamaños que este mismo observador mira)
    let roPend = 0;
    const ro = new ResizeObserver(() => { if (roPend) return; roPend = requestAnimationFrame(() => { roPend = 0; medir(); pintarMarco(); }); });
    ro.observe(a);
    const deck = $('modeDeck'); if (deck) ro.observe(deck);
    ro.observe(hud);
    new MutationObserver(() => requestAnimationFrame(medir)).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-tab'] });
    const onMq = () => { medir(); if (!movil()) { E.hoja = ''; const h = $('editHUD'); if (h) h.dataset.hoja = ''; } refrescar(); };
    if (MOVIL.addEventListener) MOVIL.addEventListener('change', onMq); else if (MOVIL.addListener) MOVIL.addListener(onMq);
    addEventListener('resize', medir);
    medir();
  }
  // Un empujón a lo elegido desde donde está (flechas, rueda); se anota cuando para.
  let empujeT = 0;
  function empujar(tx, ty, k, a) {
    const o = E.obj, g = geo();
    if (!o || !g) return;
    const P = pose(o);
    if (!P) return;
    aplicar({ obj: o, pose: P, geo: g, caja0: cajaDe(o, g) }, tx, ty, k, a);
    clearTimeout(empujeT);
    empujeT = setTimeout(() => terminar({ obj: o }), 300);
  }
  // Duplicar lo elegido (Ctrl/Cmd+D): un trazo dentro de su capa; una etiqueta, en una capa nueva encima.
  function duplicar() {
    const o = E.obj;
    if (!o) return;
    if (o.kind === 'trazo') {
      const id = o.st.params.id, list = flipTrazo.tacto.snap(id), src = list[flipTrazo.strokes(id).map(s => s.id).indexOf(o.sid)];
      if (!src) return;
      flipTrazo.tacto.restore(id, list.concat(Object.assign({}, src, { dx: src.dx + 0.04, dy: src.dy + 0.04, s: (src.s + 7919) | 0 })));
      const all = flipTrazo.strokes(id);
      E.obj = { st: o.st, kind: 'trazo', sid: all[all.length - 1].id };
    } else {
      const s = steps();
      let full = true; try { full = s.length >= EDIT_MAX_LAYERS; } catch (_) {}
      if (full) return;
      const copy = JSON.parse(JSON.stringify(o.st)), xf = copy.xf || { x: 0, y: 0, s: 1, r: 0 };
      copy.xf = Object.assign({}, xf, { x: xf.x + 0.04, y: xf.y + 0.04 });
      const at = stepIndex(o.st) + 1;
      s.splice(at, 0, copy);
      E.sel = copy; E.obj = { st: copy, kind: 'etiqueta' };
      let exp = null; try { exp = _editExpandedPanel; } catch (_) {}
      try { _editExpandedPanel = exp ? { i: at, kind: 'etiqueta' } : null; } catch (_) {}   // (el panel abierto pasa a la copia)
      refrescar();
    }
    pintarMarco();
  }
  function quitarObjeto() {
    const o = E.obj;
    if (!o) return;
    E.obj = null;
    if (o.kind === 'trazo') flipTrazo.tacto.quitar(o.st.params.id, o.sid);
    else { const i = stepIndex(o.st); if (i >= 0) { steps().splice(i, 1); E.sel = null; try { _editExpandedPanel = null; } catch (_) {} refrescar(); } }
    pintarMarco();
  }

  // Al entrar en CAPAS (lo llama _editOnEnter).
  function entrar() {
    build();
    medir();
    restaurarFuente();
    if (!E.hist.present && !window._editFuenteGuardada) { E.hist.present = foto(); E.hist.sig = firma(); }
    if (movil()) { const hud = $('editHUD'); if (hud) hud.dataset.hoja = E.hoja; }
    botones();
    pintarTira();
    pintarMarco();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { build(); medir(); }, { once: true });
  else setTimeout(() => { build(); medir(); restaurarFuente(); }, 0);

  return {
    paso, filas, entrar, importado, cambio, deshacer, rehacer, pleno, elegir, alternarDibujo,
    // (para las pruebas y las hojas de evidencia)
    estado() {
      return { movil: movil(), pleno: E.pleno, hoja: E.hoja, dibujando: document.body.classList.contains('es-dibujando'), sel: E.sel ? stepIndex(E.sel) : -1,
        obj: E.obj ? { kind: E.obj.kind, sid: E.obj.sid || null } : null, deshacer: E.hist.past.length, rehacer: E.hist.future.length, fileRev: E.fileRev };
    },
    costo() { const c = E.cost; return { veces: c.n, msMedia: c.n ? +(c.sum / c.n).toFixed(3) : 0, msMax: +c.max.toFixed(3) }; },
    costoCero() { Object.assign(E.cost, { n: 0, sum: 0, max: 0 }); },
  };
})();
window.flipEstudio = flipEstudio;
