// FLIP · COLOR en el marco (v137): el riel izquierdo de la pantalla de CÁMARA.
//
// Las cámaras que tienen colores que elegir (DSi, VFD STD, TESELA · TEJIDO: las que tienen «contexto de
// paleta») los llevan a la vista, de pie en el marco a la izquierda de la imagen, delgados y sin fondo, como
// el riel derecho de CUADRO y favoritos (gestos.js lo coloca y le hace sitio). Las demás no lo tienen.
//   · Arriba, COLOR LIBRE (el aro de arcoíris): enciende y apaga el color libre.
//   · Sin color libre: las muestras de fábrica (las de AJUSTES › COLOR, las mismas), una debajo de otra.
//   · Con color libre: los selectores de cada tinta (dos; TEJIDO, tres), las cinco ranuras guardadas y «+»
//     para guardar el par puesto en la primera ranura libre. Cambiar o borrar una ranura sigue en AJUSTES › COLOR.
// No hay ajustes nuevos: cada tecla del riel toca el mando de siempre de #palColorTabs (su muestra, su
// selector, su ranura, CLR/FREE, SAVE NEW), así que lo que cada uno hace, guarda y restaura no cambia, y
// tejido.js (que envuelve esas funciones para su contexto) sigue valiendo aquí.
//
//   flipColores.el · quiere() · paint() · estado()
(() => {
  'use strict';
  const shell = window.flipShell;
  const $ = id => document.getElementById(id);
  const tabs = $('palColorTabs');
  if (!shell || !tabs) return;
  const body = document.body;
  const RAINBOW = '<i aria-hidden="true"></i>';
  const el = shell.el('div', { id: 'gesColor', class: 'ges-riel ges-color', role: 'group', 'aria-label': 'Colores' }, `
    <button class="ges-libre" type="button" data-feel="switch" aria-pressed="false" aria-label="Color libre">${RAINBOW}</button>
    <div class="ges-muestras" role="listbox" aria-orientation="vertical" aria-label="Colores de fábrica"></div>
    <div class="ges-propios" hidden>
      <label class="ges-campo" data-campo="palFreeInk"><i aria-hidden="true"></i><small></small><input type="color"></label>
      <label class="ges-campo" data-campo="palFreePaper"><i aria-hidden="true"></i><small></small><input type="color"></label>
      <label class="ges-campo" data-campo="palFreeFondo" hidden><i aria-hidden="true"></i><small></small><input type="color"></label>
      <div class="ges-ranuras" role="listbox" aria-orientation="vertical" aria-label="Colores guardados"></div>
      <button class="ges-guarda" type="button" data-feel="key" aria-label="Guardar este color en una ranura"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg></button>
    </div>`);
  el.hidden = true;
  const libre = el.querySelector('.ges-libre'), muestras = el.querySelector('.ges-muestras'), propios = el.querySelector('.ges-propios'), ranuras = el.querySelector('.ges-ranuras');
  const campos = [...el.querySelectorAll('.ges-campo')];
  shell.cameraStrip?.(muestras, { ficha: 44 });
  shell.cameraStrip?.(propios, { ficha: 44, items: () => [...propios.querySelectorAll("label, button")] });

  const contexto = () => { try { return typeof _getVisiblePaletteContext === 'function' ? _getVisiblePaletteContext() : null; } catch (_) { return null; } };
  // (con contexto de paleta Y mandos propios: VFD da su contexto a todas sus variantes, pero solo VFD STD lee la
  //  paleta —vfd.js renderStd—; las demás no tienen hoja de mandos, `_getCamEditMode` es null)
  const editable = () => { try { return typeof _getCamEditMode === 'function' ? !!_getCamEditMode() : true; } catch (_) { return true; } };
  let dsiEnVisor = false;
  // (al salir de DSi la marca se suelta aquí mismo: si se vuelve antes de que la otra cámara pinte un cuadro,
  //  la paleta no debe entrar con una marca vieja)
  const habilita = () => body.dataset.tab === 'cam' && !body.classList.contains('portal-mode')
    && !(window.flipLab && flipLab.active) && !body.dataset.look && !!contexto() && editable() && !tabs.classList.contains('cam-color-hidden');
  const quiere = () => {
    if (camFamily !== 'DSI') dsiEnVisor = false;
    return habilita() && (camFamily !== 'DSI' || dsiEnVisor);
  };
  function cuadroPintado(family) {
    const esDsi = family === 'DSI';
    if (dsiEnVisor === esDsi) return;
    dsiEnVisor = esDsi;
    if (esDsi && quiere()) window.flipGestos?.coloca();
  }
  const libreOn = () => body.classList.contains('pal-free-mode');
  // Los rótulos de los selectores, en español (los de AJUSTES dicen INK / PAPER, CORE / ACCENT, HILO 1 / HILO 2 / FONDO).
  const ROTULO = { INK: 'tinta', PAPER: 'papel', CORE: 'núcleo', ACCENT: 'acento' };
  const rotulo = id => { const src = $(id + 'Label') || ($(id) && $(id).previousElementSibling); const t = src ? src.textContent.trim() : ''; return ROTULO[t.toUpperCase()] || t.toLowerCase(); };

  // ── Pintar (espejo de #palColorTabs) ────────────────────────────────────────
  let firmaM = '', firmaR = '';
  function paint() {
    const on = quiere();
    if (el.hidden !== !on) el.hidden = !on;
    if (!on) { shell.cameraColor?.paint(false); return; }
    const src = [...document.querySelectorAll('#palSwatches .pal-swatch')];
    // (si la página de COLOR aún no pintó sus muestras para esta cámara, se le pide)
    if (!src.length && typeof _syncPaletteModeUI === 'function') { try { _syncPaletteModeUI(); } catch (_) {} }
    const lista = [...document.querySelectorAll('#palSwatches .pal-swatch')];
    const free = libreOn();
    const sample = free
      ? 'linear-gradient(135deg, ' + $('palFreeInk').value + ' 50%, ' + $('palFreePaper').value + ' 50%)'
      : (lista.find(s => s.classList.contains('active')) || lista[0])?.style.background;
    shell.cameraColor?.paint(true, sample);
    libre.classList.toggle('is-on', free);
    libre.setAttribute('aria-pressed', String(free));
    libre.setAttribute('aria-label', free ? 'Color libre: puesto. Toca para volver a los colores de fábrica' : 'Color libre');
    muestras.hidden = free;
    propios.hidden = !free;
    // muestras de fábrica
    const fm = lista.map(s => s.style.background + '|' + (s.title || '')).join(';');
    if (fm !== firmaM) {
      firmaM = fm;
      muestras.innerHTML = lista.map((s, i) => `<button class="ges-muestra" type="button" role="option" data-i="${i}" data-feel="slide"><i aria-hidden="true"></i></button>`).join('');
      [...muestras.children].forEach((b, i) => { b.querySelector('i').style.background = lista[i].style.background; b.setAttribute('aria-label', 'Color ' + (lista[i].title || i + 1)); b.title = lista[i].title || ''; });
    }
    [...muestras.children].forEach((b, i) => { const a = !free && !!lista[i] && lista[i].classList.contains('active'); if (b.classList.contains('is-on') !== a) b.classList.toggle('is-on', a); b.setAttribute('aria-selected', String(a)); });
    // color libre: los selectores (valor y rótulo del de siempre)
    for (const c of campos) {
      const id = c.dataset.campo, orig = $(id), field = id === 'palFreeFondo' ? $('palFreeFondoField') : orig;
      const ver = !!orig && !!field && field.style.display !== 'none';
      if (c.hidden === ver) c.hidden = !ver;
      if (!ver) continue;
      const input = c.querySelector('input');
      if (document.activeElement !== input && input.value !== orig.value) input.value = orig.value;
      c.querySelector('i').style.background = orig.value;
      const r = rotulo(id);
      if (c.querySelector('small').textContent !== r) c.querySelector('small').textContent = r;
      input.setAttribute('aria-label', 'Color libre: ' + r);
    }
    // las ranuras guardadas
    const slots = [...document.querySelectorAll('#palCustomSlots .pcs-slot')];
    const fr = slots.map(s => (s.classList.contains('filled') ? s.style.background : '+') + (s.classList.contains('active-slot') ? '*' : '')).join(';');
    if (fr !== firmaR) {
      firmaR = fr;
      ranuras.innerHTML = slots.map((s, i) => {
        const lleno = s.classList.contains('filled');
        return `<button class="ges-ranura${lleno ? ' llena' : ''}${s.classList.contains('active-slot') ? ' is-on' : ''}" type="button" role="option" data-i="${i}" data-feel="slide" aria-label="${lleno ? 'Ranura ' + (i + 1) + ': usar este color' : 'Ranura ' + (i + 1) + ' vacía'}"><i aria-hidden="true"></i></button>`;
      }).join('');
      [...ranuras.children].forEach((b, i) => { if (slots[i].classList.contains('filled')) b.querySelector('i').style.background = slots[i].style.background; });
    }
  }

  // ── Tocar = tocar el mando de siempre ───────────────────────────────────────
  const luego = () => queueMicrotask(paint);
  libre.addEventListener('click', () => { const b = $(libreOn() ? 'btnPalClassic' : 'btnPalFree'); if (b) b.click(); luego(); });
  muestras.addEventListener('click', event => { const b = event.target.closest('.ges-muestra'); if (!b) return; const s = document.querySelectorAll('#palSwatches .pal-swatch')[+b.dataset.i]; if (s) s.click(); luego(); });
  ranuras.addEventListener('click', event => { const b = event.target.closest('.ges-ranura'); if (!b) return; const s = document.querySelectorAll('#palCustomSlots .pcs-slot')[+b.dataset.i]; if (s) s.click(); luego(); });
  el.querySelector('.ges-guarda').addEventListener('click', () => { const b = $('btnSlotSave'); if (b) b.click(); luego(); });
  for (const c of campos) {
    const input = c.querySelector('input');
    const pasa = type => { const orig = $(c.dataset.campo); if (!orig) return; orig.value = input.value; orig.dispatchEvent(new Event(type, { bubbles: true })); c.querySelector('i').style.background = input.value; };
    input.addEventListener('input', () => pasa('input'));
    input.addEventListener('change', () => { pasa('change'); if (typeof saveSettings === 'function') saveSettings(); luego(); });
  }

  // Se repinta cuando la página de COLOR cambia (otra cámara, otra muestra, color libre, ranuras).
  let pend = false;
  const pronto = () => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; paint(); }); };
  new MutationObserver(pronto).observe(tabs, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] });
  new MutationObserver(pronto).observe(body, { attributes: true, attributeFilter: ['class', 'data-tab', 'data-look'] });

  // ── Estilos (la tinta y el acento son los del riel: --ges-* de gestos.js) ──
  const css = document.createElement('style');
  css.id = 'gesColorEstilos';
  css.textContent = `
.ges-color { gap: 0; }
.ges-color > button, .ges-color .ges-propios > *, .ges-muestra, .ges-ranura { flex: 0 0 auto; position: relative; display: block; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 12px; background: transparent; color: var(--ges-tinta); cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.ges-color [hidden] { display: none !important; }
.ges-muestras, .ges-propios { display: flex; flex-direction: column; align-items: center; flex: 0 1 auto; width: 44px; min-height: 0; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; touch-action: pan-y; }
.ges-muestras::-webkit-scrollbar, .ges-propios::-webkit-scrollbar { display: none; }
.ges-ranuras { display: flex; flex-direction: column; align-items: center; height: auto !important; }
.ges-libre i { position: absolute; left: 10px; top: 10px; width: 24px; height: 24px; box-sizing: border-box; border-radius: 50%; background: conic-gradient(#E8423F, #F2C14E, #5CC46A, #3E9BE0, #8A5CD8, #E8423F); -webkit-mask: radial-gradient(circle, transparent 5.5px, #000 6px); mask: radial-gradient(circle, transparent 5.5px, #000 6px); }
.ges-libre.is-on { box-shadow: inset 0 0 0 2px var(--ges-acento); }
.ges-muestra i { position: absolute; left: 8px; top: 8px; width: 28px; height: 28px; border-radius: 8px; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .2), 0 1px 3px rgba(0, 0, 0, .25); }
.ges-muestra.is-on i, .ges-ranura.is-on i { box-shadow: 0 0 0 2px var(--ges-fondo, rgba(9, 10, 11, .9)), 0 0 0 4px var(--ges-acento); }
body[data-piel="interfaz"] .ges-color { --ges-fondo: var(--si-banda, #EEE8D8); }
.ges-campo { height: 46px !important; }
.ges-campo i { position: absolute; left: 11px; top: 4px; width: 22px; height: 22px; border-radius: 50%; box-shadow: 0 0 0 2px var(--ges-tinta), 0 1px 3px rgba(0, 0, 0, .3); }
.ges-campo small { position: absolute; left: 0; right: 0; top: 31px; text-align: center; font: 700 9px/1 var(--si-fuente, var(--font-ui, system-ui)); letter-spacing: 0; color: var(--ges-tinta); text-shadow: var(--ges-sombra); white-space: nowrap; }
.ges-campo input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: .001; border: 0; padding: 0; cursor: pointer; }
.ges-ranura i { position: absolute; left: 11px; top: 11px; width: 22px; height: 22px; box-sizing: border-box; border-radius: 7px; border: 1.5px dashed var(--ges-suave); }
.ges-ranura.llena i { border: 0; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .2); }
.ges-guarda svg { width: 20px; height: 20px; display: block; margin: auto; filter: drop-shadow(var(--ges-sombra)); }
.ges-color button:active, .ges-campo:active { transform: scale(.93); }
/* FRANJA (la imagen llena el ancho: gestos.js pone data-forma="franja"): el riel se tiende encima de la imagen, en una fila
   de 44 de alto que se desliza de lado */
.ges-color[data-forma="franja"] :is(.ges-muestras, .ges-propios) { flex-direction: row; width: auto; height: 44px; min-width: 0; overflow-x: auto; overflow-y: hidden; touch-action: pan-x; }
.ges-color[data-forma="franja"] .ges-muestras { scroll-snap-type: x mandatory; }
.ges-color[data-forma="franja"] .ges-muestra { scroll-snap-align: start; }
.ges-color[data-forma="franja"] .ges-propios > .ges-ranuras { display: flex !important; flex-direction: row; width: auto; height: 44px !important; }
.ges-color[data-forma="franja"] .ges-propios > .ges-campo { width: 44px; height: 44px !important; }
.ges-color[data-forma="franja"] .ges-campo i { top: 3px; } .ges-color[data-forma="franja"] .ges-campo small { top: 29px; }
`;
  document.head.appendChild(css);

  window.flipColores = {
    el, habilita, quiere, paint, cuadroPintado,
    estado: () => ({ visible: !el.hidden, contexto: contexto(), libre: libreOn(), muestras: muestras.children.length, puesta: [...muestras.children].findIndex(b => b.classList.contains('is-on')), ranuras: [...ranuras.children].filter(b => b.classList.contains('llena')).length }),
  };
})();
