// FLIP FL-27 · el aparato.
// Construye la interfaz física (banda superior con su pantallita, visor, botonera de CAM,
// lanzador de módulos, visor de la última toma) y la conecta al motor que ya existe en
// index.html. No reimplementa nada: cada mando llama a la misma función o pulsa el mismo
// control de siempre.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, attrs = {}, html = '') => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    node.innerHTML = html;
    return node;
  };

  // ── Iconos (trazo propio, sin emoji) ────────────────────────────────────────
  const PATHS = {
    cam: '<path d="M3 8.5A1.5 1.5 0 0 1 4.5 7H7l1.4-2h7.2L17 7h2.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/><circle cx="12" cy="13" r="3.6"/>',
    video: '<rect x="3" y="6.5" width="12.5" height="11" rx="2"/><path d="M15.5 10.5 21 7.5v9l-5.5-3"/>',
    flip: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7"/><path d="M20 4v4.7h-4.7"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.3"/><path d="M4 20v-4.7h4.7"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/><circle cx="12" cy="12" r="6.6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3"/>',
    audio: '<path d="M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4.5 4 3.5 3-2.5 4.5 4"/>',
    share: '<path d="M12 15V4"/><path d="m7.5 8 4.5-4.5L16.5 8"/><path d="M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"/>',
    folder: '<path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2 2.5h8a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5"/><path d="M4 4v4.5h4.5"/>',
    rec: '<circle cx="12" cy="12" r="6.5" fill="currentColor" stroke="none"/>',
    dot: '<circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/>',
    play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
    pause: '<rect x="6.5" y="5.5" width="4" height="13" rx="1" fill="currentColor" stroke="none"/><rect x="13.5" y="5.5" width="4" height="13" rx="1" fill="currentColor" stroke="none"/>',
    full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    back: '<path d="m14 6-6 6 6 6"/>',
    layers: '<rect x="3.5" y="8" width="12" height="12" rx="2.5"/><path d="M8 4h9.5A2.5 2.5 0 0 1 20 6.5V16"/>',
    chev: '<path d="m6 9 6 6 6-6"/>',
    bolt: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
    ascii: '<path d="M4 18 8 6l4 12M5.5 14h5"/><path d="M15 9.5h5.5M14.5 13.5H20M17 6.5l-1 10M20 6.5l-1 10"/>',
    sono: '<path d="M3 12h2l2-6 3 13 3-16 3 12 2-5 1 2h2"/>',
    wmp: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    scrash: '<path d="M4 6h10M9 6v4h11M4 14h7v4h9M4 18h3"/>',
    sflow: '<circle cx="12" cy="7" r="3"/><path d="M6 20c0-4 2.5-6.5 6-6.5s6 2.5 6 6.5"/><path d="M3 10c0-3 1.5-5.5 3.5-6.5M21 10c0-3-1.5-5.5-3.5-6.5"/>',
    edit: '<path d="m12 4 8.5 4.5L12 13 3.5 8.5z"/><path d="m3.5 12.5 8.5 4.5 8.5-4.5"/><path d="m3.5 16.5 8.5 4.5 8.5-4.5"/>',
    stage: '<rect x="3" y="5" width="18" height="11" rx="1.5"/><path d="M8 20h8M12 16v4"/>',
    portal: '<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/><path d="M9 9.5h6v5H9z"/>',
    hand: '<path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V11m0-1.5V5a1.5 1.5 0 0 1 3 0v6m0-3.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-.6a5 5 0 0 1-3.9-1.9L4.5 15a1.6 1.6 0 0 1 2.4-2.1L8 14"/>',
  };
  if (window.flipRollo) Object.assign(PATHS, flipRollo.paths);
  const icon = (name, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${PATHS[name] || ''}</svg>`;
  const maskCache = {};
  const iconMask = name => maskCache[name] || (maskCache[name] = 'url("data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${(PATHS[name] || '').replace(/currentColor/g, '#000')}</svg>`) + '")');

  // Módulos: clave, nombre, descripción y color de su botón.
  const MODULES = [
    ['cam', 'CAM', 'Cámara y filtros', '#ec5b45'], ['portal', 'PORTAL', 'Abre una ventana con las manos', '#8b79d6'],
    ['ascii', 'ASCII', 'Imagen con caracteres', '#566679'], ['sflow', 'FLOW', 'Siluetas y tipografía', '#33b09f'],
    ['scrash', 'GLITCH', 'Distorsión de imagen', '#f08a2d'],
    ['sono', 'SONO', 'Ondas de sonido', '#3ca956'], ['wmp', 'ESCENAS', 'Visualizador musical', '#f0ae2b'],   // (textos v137: «WMP» → «escenas», como en MODOS; el id sigue siendo wmp)
    ['edit', 'EDIT', 'Por capas', '#7d7768'], ['stage', 'STAGE', 'Central de visuales en vivo', '#3b3c3f'],   // (estudio v137: «Edición por capas» no cabía en la pantallita del teléfono)
  ];
  if (window.flipRollo) for (const item of MODULES) if (flipRollo.palette[item[0]]) item[3] = flipRollo.palette[item[0]][0];   // (el que no trae color se queda con el suyo)
  // Cuatro modos, y dentro de cada uno sus variantes (los diez módulos del motor). Quien abre el
  // lanzador elige entre cuatro cosas, no entre diez: [id, nombre, null, icono, [[módulo, rótulo]…]].
  // (textos v137: el tercer campo era un subtítulo que repetía el nombre o las variantes; se quitó y el hueco
  //  se queda para no mover los índices que leen silueta.js y otros)
  const MODES = [
    ['camara', 'CÁMARA', null, 'cam', [['cam', 'CÁMARAS'], ['portal', 'PORTAL'], ['ascii', 'ASCII'], ['sflow', 'FLOW'], ['scrash', 'GLITCH']]],
    ['sono', 'SONO', null, 'sono', [['sono', 'ONDAS'], ['wmp', 'ESCENAS']]],
    // (estudio-uno) ESTUDIO: su página, de un toque; edit (CAPAS) queda solo para nombrarlo (PÍXEL FINO)
    ['estudio', 'ESTUDIO', null, 'edit', [['edit', 'CAPAS']]],
    ['stage', 'STAGE', null, 'stage', [['stage', 'STAGE']]],
  ];
  // Puertas: el modo que vive en su propia página; su tarjeta, de un toque, lleva ahí (flipShell.abreEstudio).
  const PUERTAS = { estudio: './estudio2/' };
  const modeOf = key => MODES.find(mode => mode[4].some(sub => sub[0] === key)) || MODES[0];
  const lastOf = mode => { try { const key = localStorage.getItem('flip.modo.' + mode[0]); if (mode[4].some(sub => sub[0] === key)) return key; } catch (_) {} return mode[4][0][0]; };

  // ── Construcción ────────────────────────────────────────────────────────────
  document.body.prepend(el('div', { id: 'camBody', 'aria-hidden': 'true' }));
  const top = el('header', { id: 'shellTop' }, `
    <button class="camera-back" id="shellBack" type="button" hidden aria-label="Volver a cámara">‹ Cámara</button>
    <button class="hw hw-keycap" data-color="slate" id="shellModule" type="button" aria-haspopup="dialog" aria-controls="shellLauncher" aria-expanded="false" aria-label="Cambiar de módulo">${icon('cam')}<span id="shellModuleName">CAM</span>${icon('chev', 'class="chev"')}</button>
    <div id="deckRec" aria-hidden="true"><i></i><span id="deckRecTime">00:00</span></div>
    <div class="hw-lcd" id="shellLcd" role="status" aria-live="off">
      <div id="lcdLine1"><span id="lcdLook">FLIP</span><span id="lcdRec"><i></i><span id="lcdRecTime">REC 00:00</span></span></div>
      <div id="lcdLine2"><span id="lcdFps">-- FPS</span><span id="lcdFormat">4:3 HD</span><span class="lcd-batt" id="lcdBatt" hidden><i></i><i></i><i></i><i></i></span></div>
      <div id="lcdReadout" aria-hidden="true"><div><span id="lcdParam"></span><span id="lcdValue"></span></div><div id="lcdBar">${'<i></i>'.repeat(16)}</div></div>
    </div>
    <button class="hw hw-candy sm" id="shellAudio" type="button" aria-label="Entradas de audio">${icon('audio')}</button>
`);
  const lcd = el('div', { id: 'lcd', 'aria-hidden': 'true' });
  const osd = el('div', { id: 'osd' }, `
    <div id="osdFrame"></div>
    <div id="osdRec"><i></i><span id="osdRecTime">00:00</span></div>
    <div id="osdHint" role="status"></div>`);
  const deck = el('footer', { id: 'camDeck' }, `
    <div class="deck-variants" id="deckVariants" role="tablist" aria-label="Variante"></div>
    <div class="deck-groups" id="deckGroups" role="tablist" aria-label="Tipo de cámara"></div>
    <div class="deck-looks"><div class="deck-looks-track" id="deckLooks" role="listbox" aria-label="Cámaras"></div></div>
    <div class="deck-main">
      <div class="deck-left">
        <button class="hw" id="deckGallery" type="button" aria-label="Abrir el carrete"><b class="cam-capture-face">${icon('image')}</b></button>
        <div class="deck-mode">
          <span class="hw-print"><b data-mode-label="foto">FOTO</b><b data-mode-label="video">VIDEO</b></span>
          <button class="hw hw-switch" id="deckModeSwitch" type="button" role="switch" aria-checked="false" aria-label="Foto o video">
            <i aria-hidden="true"></i>
            <span class="cam-capture-face" aria-hidden="true"><span class="cam-mode-labels" aria-hidden="true"><span>Foto</span><span>Video</span></span>
            <span class="cam-mode-track" aria-hidden="true"><span class="cam-mode-thumb"></span></span></span>
          </button>
        </div>
      </div>
      <button class="hw" id="deckShutter" type="button" aria-label="Disparar"><i></i></button>
      <div class="deck-right">
        <div class="hw-labeled"><button class="hw hw-candy" data-color="mustard" id="deckAdjust" type="button" aria-label="Parámetros de la cámara"><span class="cam-capture-face" aria-hidden="true"></span>${icon('sliders')}<b class="tecla-rotulo" aria-hidden="true">ajustes</b></button><span class="hw-print">Parámetros</span></div>
        <div class="hw-labeled"><button class="hw hw-candy" data-color="mint" id="deckFlip" type="button" aria-label="Cambiar entre cámara frontal y trasera"><span class="cam-capture-face" aria-hidden="true"></span>${icon('flip')}</button><span class="hw-print"></span></div>
      </div>
    </div>`);
  const launcher = el('div', { id: 'shellLauncher', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Modos de FLIP' }, `
    <div class="launcher-head"><button class="camera-back" id="launcherClose" type="button" aria-label="Volver a cámara">‹</button><h2>MODOS</h2><button id="shellSettings" class="camera-back" type="button" title="Formato y audio" aria-label="Formato, resolución y audio">${icon('gear')}</button></div>
    <div class="launcher-grid">${MODES.map(([id, title, , ico, subs]) => PUERTAS[id]
      ? `<button class="hw launcher-card" type="button" data-mode="${id}" data-puerta="${PUERTAS[id]}"><em>${icon(ico)}</em><strong>${title}</strong></button>`
      : subs.length === 1
      ? `<button class="hw launcher-card" type="button" data-mode="${id}" data-module="${subs[0][0]}"><em>${icon(ico)}</em><strong>${title}</strong></button>`
      : `<div class="launcher-card" data-mode="${id}">` + (id === 'sono'
        ? `<button id="launcherSono" class="hw launcher-sub" type="button" aria-label="Música"><em>${icon(ico)}</em><strong>${title}</strong></button>`
        : `<div class="launcher-modo"><em>${icon(ico)}</em><strong>${title}</strong></div>`) +
        `<div class="launcher-subs" role="group" aria-label="Variantes de ${title}">${subs.map(([key, label]) => `<button class="hw launcher-sub" type="button" data-module="${key}">${label}</button>`).join('')}</div></div>`).join('')}</div>`);
  // (textos v137: un solo nombre, «carrete», en la tecla, el título y el lector de pantalla; antes TOMA / ÚLTIMA TOMA / CARRETE)
  const viewer = el('div', { id: 'shellViewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Carrete' }, `
    <div class="launcher-head"><h2 id="viewerTitle">CARRETE</h2><button class="hw hw-candy sm" id="viewerClose" type="button" aria-label="Cerrar">${icon('close')}</button></div>
    <div class="viewer-stage" id="viewerStage"></div>
    <div class="viewer-roll" id="viewerRoll" role="listbox" aria-label="Carrete" hidden></div>
    <div class="viewer-meta" id="viewerMeta"></div>
    <div class="viewer-actions"><button type="button" id="viewerSave">Guardar otra vez</button><button type="button" id="viewerDelete" hidden>Borrar</button><button type="button" class="primary" id="viewerShare">Compartir</button></div>
    <div class="viewer-actions" id="viewerAllRow" hidden><button type="button" class="primary" id="viewerAll">Guardar todo</button></div>
    <div class="viewer-carpeta" id="viewerFolderRow" hidden><button type="button" id="viewerFolder"></button><button type="button" id="viewerFolderOff" hidden>quitar</button></div>`);
  document.body.append(top, lcd, osd, deck, launcher, viewer);

  // La portada: su pantalla lleva el logo vivo (activar.js). (textos v137: sin «hola», «FL-27 · LISTA» ni el
  // rótulo «FL-27 · cámara digital»: estado que no informa y el modelo repetido.)
  const splashEl = $('splash');
  if (window.flipRollo) flipRollo.mount(splashEl, deck, launcher);

  // ── Grano mate ──────────────────────────────────────────────────────────────
  // Cada material del aparato lleva su grano (shell.css, .grano): relieve en el plástico, apenas
  // en lo lustroso y en el cristal, de película en el logo de la portada. El visor, los lienzos de
  // los módulos, las fotos y lo que flota sobre ellos (avisos, la barra de exportar, el ajuste de
  // SFLOW) no están en ninguna lista: la imagen se queda limpia. Se enciende y se apaga en Modos › Apariencia (y se recuerda).
  const GRANO_BARRAS = '#shellTop, #camDeck, #flipBottomNav, #barSflow, #barEdit, #barStage, #scrashControls, #sonoHUD, #wmpHUD, #editHUD, .rig-side';
  const GRANO_HOJAS = '#lcd, #flipSettingsPanel, #shellLauncher, #shellViewer, #splash, #asciiPanel, #upPanel, .rig-panel, .cs-rack, #navPicker .nav-panel, #mudanzaPanel';
  const GRANO_PIEZAS = '.hw-candy, #deckShutter, .hw-lcd, #deckGallery';
  const GRANO_KEY = 'flip.rollo.grano';
  let granoTimer = 0;
  const granoSoon = () => { clearTimeout(granoTimer); granoTimer = setTimeout(grano, 140); };
  // Si una pieza rehace su contenido (la pantallita al arrancar), su capa vuelve sola.
  const granoWatch = new MutationObserver(() => granoSoon());
  // (pone la capa si falta y anota su superficie; anclarla y vigilarla va después, con todas puestas: grano())
  const capaGrano = (host, kind, nuevas) => {
    let layer = host.querySelector(':scope > .grano');
    if (!layer) {
      layer = el('i', { class: 'grano' + (kind ? ' ' + kind : ''), 'aria-hidden': 'true' });
      host.appendChild(layer);
      nuevas.push(host);
    }
    return layer;
  };
  // El grano de ENCIMA (solo en la piel INTERFAZ, silueta.css): una hermana de la capa de grano que va
  // por encima de la letra y los iconos de cada barra y hoja. Estática, sin modos de fusión ni
  // máscaras; nunca en el visor (#lcd), y lo que es imagen sube por encima de ella (silueta.css).
  const capaSobre = host => {
    let layer = host.querySelector(':scope > .grano-sobre');
    if (!layer) { layer = el('i', { class: 'grano-sobre', 'aria-hidden': 'true' }); host.appendChild(layer); }
    return layer;
  };
  // Primero se ponen todas las capas que faltan y después se mide, todo junto: medir justo después de poner
  // cada capa obligaba a recalcular los estilos de toda la página una vez por capa (~40 al arrancar, ~150 ms
  // con la CPU ×4). Ninguna capa cambia lo que se mide (cada una queda dentro de su superficie o no se ve).
  function grano() {
    if (document.body.dataset.grano === 'no') return;
    const nuevas = [];
    const superficies = [...document.querySelectorAll(GRANO_BARRAS + ', ' + GRANO_HOJAS)].map(surface =>
      [surface, capaGrano(surface, '', nuevas), surface.id === 'lcd' ? null : capaSobre(surface)]);
    const piezas = [...document.querySelectorAll(GRANO_PIEZAS)].map(piece => [piece, capaGrano(piece, 'leve', nuevas)]);
    const hero = document.querySelector('.splash-hero');
    if (hero) capaGrano(hero, 'pelicula', nuevas);
    const body = $('camBody'), fondo = body && capaGrano(body, '', nuevas);
    // Lo que acaba de llevar capa la ancla (si no la anclaba ya) y, si rehace su contenido, la capa vuelve sola.
    const sueltas = nuevas.filter(host => getComputedStyle(host).position === 'static');
    for (const host of sueltas) host.classList.add('grano-ancla');
    for (const host of nuevas) granoWatch.observe(host, { childList: true });
    // Una hoja con desplazamiento: el grano cubre todo su contenido, no solo lo que asoma (el visor no se mide).
    for (const [surface, layer, sobre] of superficies) {
      if (!sobre) continue;
      if (layer.style.height) layer.style.height = sobre.style.height = '';
      if (surface.scrollHeight > surface.clientHeight + 1) layer.style.height = sobre.style.height = surface.scrollHeight + 'px';
    }
    // Las piezas están pintadas en su borde (border-image): su capa cubre la pieza entera.
    const bordes = piezas.map(([piece]) => { const style = getComputedStyle(piece); return ['Left', 'Top', 'Right', 'Bottom'].map(side => parseFloat(style['border' + side + 'Width']) || 0); });
    piezas.forEach(([, layer], i) => {
      const b = bordes[i], box = b.join(' ');
      if (layer.dataset.borde === box) return;
      layer.dataset.borde = box;
      layer.style.left = -b[0] + 'px'; layer.style.top = -b[1] + 'px';
      layer.style.width = 'calc(100% + ' + (b[0] + b[2]) + 'px)'; layer.style.height = 'calc(100% + ' + (b[1] + b[3]) + 'px)';
    });
    // La carcasa de fondo lleva su grano en todo menos donde hay una barra, que trae el suyo:
    // así no hay franja sin grano entre piezas ni sitio donde se junten dos capas.
    if (body) {
      const base = fondo.getBoundingClientRect();
      let path = 'M0 0H' + base.width.toFixed(1) + 'V' + base.height.toFixed(1) + 'H0Z';
      document.querySelectorAll(GRANO_BARRAS).forEach(bar => {
        const r = bar.getBoundingClientRect(), style = getComputedStyle(bar);
        if (r.width < 8 || r.height < 8 || style.display === 'none' || style.visibility === 'hidden') return;
        path += 'M' + (r.left - base.left).toFixed(1) + ' ' + (r.top - base.top).toFixed(1) + 'h' + r.width.toFixed(1) + 'v' + r.height.toFixed(1) + 'h' + (-r.width).toFixed(1) + 'Z';
      });
      fondo.style.clipPath = 'path(evenodd, "' + path + '")';
    }
  }
  const setGrano = on => {
    document.body.dataset.grano = on ? 'si' : 'no';
    try { localStorage.setItem(GRANO_KEY, on ? 'si' : 'no'); } catch (_) {}
    if (on) grano();
  };
  let granoOn = true;
  try { granoOn = localStorage.getItem(GRANO_KEY) !== 'no'; } catch (_) {}
  setGrano(granoOn);
  new MutationObserver(granoSoon).observe(document.body, { attributes: true, attributeFilter: ['data-tab', 'data-tema'] });
  addEventListener('click', granoSoon, true);
  addEventListener('resize', granoSoon);
  window.flipGrano = { paint: grano, set: setGrano, on: () => document.body.dataset.grano !== 'no' };

  // ── Geometría del visor ─────────────────────────────────────────────────────
  // relayout() pregunta aquí cuánto mide el cristal donde va el visor de CAM.
  window.flipShellGlass = function () {
    const rect = osd.getBoundingClientRect();
    return rect.width > 40 && rect.height > 40 ? { w: rect.width, h: rect.height } : null;
  };
  let deckHeight = -1;
  function measureDeck() {
    if (document.body.dataset.tab !== 'cam') return;
    const landscape = !deck.classList.contains('nav-camera') && LANDSCAPE.matches;
    const height = landscape ? 0 : Math.round(deck.getBoundingClientRect().height);
    const resized = height !== deckHeight;
    if (resized) {
      deckHeight = height;
      document.documentElement.style.setProperty('--deck-h', height + 'px');
    }
    if (typeof relayout === 'function') relayout();
    // Al mover el cristal, sus rieles fijos tienen que seguirlo en el mismo cuadro.
    if (resized) window.flipGestos?.coloca();
    frameMarks();
  }
  // Las esquinas de encuadre se colocan sobre la imagen, un poco hacia dentro.
  function frameMarks() {
    const glass = osd.getBoundingClientRect(), image = display.getBoundingClientRect();
    if (!glass.width || !image.width) return;
    const body = document.body;
    if (deck.classList.contains('nav-camera')) {
      const y = image.top + 'px';
      if (body.style.getPropertyValue('--cam-visor-y') !== y) body.style.setProperty('--cam-visor-y', y);
    }
    if (deck.classList.contains('nav-camera') && body.dataset.piel === 'objeto') {
      const marco = parseFloat(getComputedStyle(document.body).getPropertyValue('--cam-marco')) || 10;
      const style = document.body.style;
      for (const [key, value] of Object.entries({ x: image.left - marco, y: image.top - marco,
        ancho: image.width + 2 * marco, alto: image.height + 2 * marco })) {
        const px = value + 'px';
        if (style.getPropertyValue('--cam-foto-' + key) !== px) style.setProperty('--cam-foto-' + key, px);
      }
    }
    const width = image.width + 'px';
    if (deck.style.getPropertyValue('--nav-width') !== width) deck.style.setProperty('--nav-width', width);
    osd.style.setProperty('--frame-x', ((glass.width - image.width) / 2 + image.width * 0.07).toFixed(1) + 'px');
    osd.style.setProperty('--frame-y', ((glass.height - image.height) / 2 + image.height * 0.07).toFixed(1) + 'px');
  }
  new ResizeObserver(frameMarks).observe(display);
  // (modulos v137: medido en el cuadro siguiente: medir dentro del aviso cambia el tamaño del visor, que otro
  //  observador vigila, y Safari lo da por error de página «ResizeObserver loop»)
  let deckPendiente = 0;
  const measureSoon = () => {
    if (!deckPendiente) deckPendiente = requestAnimationFrame(() => { deckPendiente = 0; measureDeck(); });
  };
  new ResizeObserver(measureSoon).observe(deck);
  // (v173: con el teléfono acostado la bandeja abierta ensancha la columna de la izquierda y el cristal se achica sin
  //  que cambie la caja de la botonera: el visor se vuelve a encajar cuando cambia el cristal)
  new ResizeObserver(measureSoon).observe(osd);
  new MutationObserver(measureSoon).observe(display, { attributes: true, attributeFilter: ['width', 'height'] });
  window.addEventListener('resize', () => requestAnimationFrame(measureDeck));
  window.addEventListener('orientationchange', () => setTimeout(measureDeck, 250));

  // ── CAM: diapositivas, variantes, modo ──────────────────────────────────────
  const looks = $('deckLooks'), variants = $('deckVariants');
  const describe = {};
  document.querySelectorAll('.cam-fam-btn').forEach(btn => { describe[btn.dataset.family] = btn.querySelector('small')?.textContent || ''; });
  // Las cámaras van en tres cajones: FILM (película revelada), DIGITAL (las de siempre) y CUSTOM (el
  // clonador). Cada cajón recuerda cuál fue su última cámara.
  const GROUPS = [['film', 'FILM'], ['digital', 'DIGITAL'], ['custom', 'CUSTOM']];
  const groupOf = family => (CAM_FAMILIES[family] && CAM_FAMILIES[family].grupo) || 'digital';
  const groups = $('deckGroups');
  const FILTROS = MODES[0][4].filter(([key]) => key !== 'cam');
  groups.innerHTML = GROUPS.map(([id, label]) => `<button class="deck-group" type="button" role="tab" data-group="${id}"><span>${label}</span></button>`).join('');
  let camOfGroup = {};
  try { camOfGroup = JSON.parse(localStorage.getItem('flip.grupos') || '{}') || {}; } catch (_) {}
  // (la foto de cada ficha se pone después de montar la banda, junto a mountCameraNav: en CÁMARA esta
  //  fila va oculta, y con la foto puesta desde aquí la primera medida del arranque las pedía todas)
  const lookPhoto = (family, variant) => `url('./body/look-${family}${variant ? '-' + variant : ''}.webp')`;
  Object.entries(CAM_FAMILIES).forEach(([key, cfg]) => {
    // (una familia «por variante» pone una diapositiva por cada una: las películas de FILM)
    for (const variant of cfg.porVariante ? cfg.variants : [null]) {
      const attrs = { class: 'hw look', type: 'button', role: 'option', 'data-family': key, 'data-group': groupOf(key), title: variant ? variant.hint || '' : describe[key] || '' };
      if (variant) attrs['data-variant'] = variant.id;
      const tile = el('button', attrs, `<i></i><span>${variant ? variant.label : cfg.displayLabel || cfg.label}</span>`);
      looks.appendChild(tile);
    }
  });
  // Pone una cámara (y, si se pide y existe, una variante suya).
  function pickCam(family, variant) {
    if (family !== camFamily) _setCamFamily(family, variant);
    else if (variant && variant !== camVariant && _getCamFamilyConfig().variants.some(v => v.id === variant)) { camVariant = variant; _applyCamState(); saveSettings(); }
    globalThis.flipTelemetria?.elegida();
  }
  let hintTimer = 0;
  function hint(text, ms = 1900) {
    const node = $('osdHint');
    if (!text) { node.classList.remove('is-on'); return; }
    node.textContent = text;
    node.classList.add('is-on');
    clearTimeout(hintTimer);
    if (ms > 0) hintTimer = setTimeout(() => node.classList.remove('is-on'), ms);
  }
  // Otros módulos (Portal) pueden añadir diapositivas propias y atender su pulsación.
  const lookHandlers = [];
  looks.addEventListener('click', event => {
    const tile = event.target.closest('.look');
    if (!tile) return;
    for (const handler of lookHandlers) if (handler(tile) === true) return;
    if (!tile.dataset.family || tile.classList.contains('is-on')) return;
    pickCam(tile.dataset.family, tile.dataset.variant);         // (sin letrero de qué es: la imagen ya lo dice, y al pasar rápido estorbaba)
  });
  variants.addEventListener('click', event => {
    const key = event.target.closest('[data-variant]');
    if (!key) return;
    camVariant = key.dataset.variant;
    _applyCamState();
    saveSettings();
  });

  // Un marco de nueve cortes solo se pinta sin costuras si su ancho cae en píxeles enteros de la
  // pantalla; con densidades como 2,625 o 3,5 no cae, y entre corte y corte asoma una raya del fondo.
  function snapEdges() {
    const dpr = window.devicePixelRatio || 1, root = document.documentElement.style;
    for (const n of [9, 12, 17, 18, 20, 21, 22]) root.setProperty('--bw' + n, (Math.max(1, Math.round(n * dpr)) / dpr).toFixed(4) + 'px');
  }
  snapEdges();
  addEventListener('resize', snapEdges);

  let shownFamily = '';
  // Mientras se mueve un mando, la pantallita dice cuál es y cuánto vale (y vuelve sola a lo suyo).
  let readoutTimer = 0;
  function readout(label, value, ratio) {
    const box = $('shellLcd');
    $('lcdParam').textContent = label || '';
    $('lcdValue').textContent = value == null ? '' : String(value);
    const cells = $('lcdBar').children, lit = ratio == null ? -1 : Math.round(ratio * cells.length);
    $('lcdBar').style.visibility = ratio == null ? 'hidden' : '';
    for (let i = 0; i < cells.length; i++) cells[i].classList.toggle('on', i < lit);
    box.classList.add('is-readout');
    clearTimeout(readoutTimer);
    readoutTimer = setTimeout(() => box.classList.remove('is-readout'), 1600);
  }
  const lookLabel = { text: null };
  // El cajón de la cámara PUESTA (no la pestaña que se hojea), para la mascota del disparador: en la
  // piel INTERFAZ, el color de enfrente lo dice (silueta.css). Fuera de CÁMARA vale el de FILM.
  function syncGrupo() {
    const grupo = currentModule() === 'cam' ? groupOf(camFamily) : 'film';
    if (document.body.dataset.grupo !== grupo) document.body.dataset.grupo = grupo;
  }
  function syncCam() {
    const cfg = _getCamFamilyConfig();
    const custom = document.body.dataset.look || '', group = groupOf(camFamily);
    syncGrupo();
    looks.querySelectorAll('.look').forEach(tile => {
      const on = custom ? tile.dataset.look === custom : tile.dataset.family === camFamily && (!tile.dataset.variant || tile.dataset.variant === camVariant);
      tile.classList.toggle('is-on', on);
      tile.setAttribute('aria-selected', String(on));
      if (tile.dataset.group) tile.hidden = !document.body.classList.contains('portal-mode') && tile.dataset.group !== group;
    });
    paintFiltros();
    const mine = camFamily + (cfg.porVariante ? ':' + camVariant : '');
    if (camOfGroup[group] !== mine) { camOfGroup[group] = mine; try { localStorage.setItem('flip.grupos', JSON.stringify(camOfGroup)); } catch (_) {} }
    if (shownFamily !== mine + custom) {
      shownFamily = mine + custom;
      const active = looks.querySelector('.look.is-on');
      if (active) active.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
    // (una variante «oculta» vale, pero no va en la fila: los looks de CLON que viven en su galería)
    const all = custom ? [] : (cfg.variants || []), list = cfg.porVariante ? [] : all.filter(v => !v.oculta);
    const signature = (custom || camFamily) + ':' + list.map(v => v.id).join(',');
    if (variants.dataset.signature !== signature) {
      variants.dataset.signature = signature;
      variants.dataset.count = String(list.length);
      variants.innerHTML = list.map(v => `<button class="hw hw-keycap" type="button" role="tab" data-variant="${v.id}"${v.hint ? ` title="${v.hint.replace(/"/g, '&quot;')}"` : ''}><span>${v.label}</span></button>`).join('');
      variants.style.visibility = list.length ? '' : 'hidden';
    }
    variants.querySelectorAll('[data-variant]').forEach(key => {
      const on = key.dataset.variant === camVariant;
      key.classList.toggle('is-on', on);
      key.setAttribute('aria-selected', String(on));
    });
    const variantLabel = all.find(v => v.id === camVariant)?.label || '';
    const name = lookLabel.text || (cfg.soloVariante && variantLabel && camVariant !== 'NUEVO' ? variantLabel : (cfg.displayLabel || cfg.label) + (list.length > 1 || (cfg.porVariante && variantLabel) ? ' · ' + variantLabel : ''));
    if (currentModule() === 'cam') $('lcdLook').textContent = name;
    else if (currentModule() === 'portal') $('lcdLook').textContent = 'PORTAL · ' + name;   // (camara v137: sin el prefijo «PORTAL »: la fila de PORTAL ya está a la vista)
    syncFormat();
  }
  // Las pestañas pertenecen al catálogo de cámara. El encabezado identifica los demás módulos.
  function paintFiltros() {
    groups.dataset.en = (window.flipShell ? flipShell.module() : 'cam') === 'cam' ? 'camaras' : 'filtro';
  }
  function syncFormat() {
    const res = { low: 'SD', medium: 'HD', high: 'HD+', max: 'MÁX' }[flipAudioSettings?.resolution] || '';
    $('lcdFormat').textContent = _getCurrentAspectId() + (res ? ' ' + res : '');
  }

  const btnMode = $('btnRecord'), btnShot = $('btnCapture');
  function syncMode() {
    if (typeof deckOf === 'function' && deckOf()) return paintDeck();   // (modulos v137: ESTAMPILLAS vive sobre CAM con su propia botonera)
    const video = camMode === 'video';
    document.body.classList.toggle('cam-video', video);
    $('deckModeSwitch').setAttribute('aria-checked', String(video));
    deck.querySelectorAll('[data-mode-label]').forEach(label => label.classList.toggle('is-on', (label.dataset.modeLabel === 'video') === video));
    const recording = btnShot.classList.contains('recording');
    document.body.classList.toggle('is-recording', recording);
    $('deckShutter').setAttribute('aria-label', recording ? 'Detener la grabación' : video ? 'Grabar video' : 'Tomar foto');
    const time = (btnShot.querySelector('.btn-icon')?.textContent || '').trim();
    const shown = /^\d\d:\d\d$/.test(time) ? time : '00:00';
    $('osdRecTime').textContent = shown;
    $('lcdRecTime').textContent = 'REC ' + shown;
    $('deckRecTime').textContent = shown;   // (v173: con el teléfono acostado el tiempo va bajo Modos, fuera de la imagen)
  }
  new MutationObserver(syncMode).observe(btnMode, { subtree: true, childList: true, characterData: true });
  new MutationObserver(syncMode).observe(btnShot, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });

  // ── Una sola botonera para todos los modos ──────────────────────────────────
  // El pupitre de la cámara (última toma, FOTO/VIDEO, disparador, AJUSTES y un botón de contexto)
  // es el mismo en ASCII, GLITCH, SONO, WMP y EDIT: la misma pieza se muda de sitio y
  // cada mando llama al botón propio del módulo, que sigue existiendo, oculto.
  //   toggle + shoot: módulos con su propio modo foto/video.   snap + rec: módulos con dos botones.
  //   hud: la consola que AJUSTES abre y cierra.   source: lo que hace FUENTE (si no, GIRAR).
  const DECKS = {
    ascii: { video: () => asciiCamMode === 'video', toggle: 'btnAsciiMode', shoot: 'btnAsciiCapture', adjust: () => $('btnAsciiEdit').click() },
    scrash: { video: () => scrashCamMode === 'video', toggle: 'btnScrashMode', shoot: 'btnScrashSnap', hud: true },
    sono: { snap: 'btnSonoCapture', rec: 'btnSonoRec', hud: true, source: () => $('sonoPerm').classList.toggle('visible') },
    wmp: { snap: 'btnWmpCapture', rec: 'btnWmpRec', hud: true, source: () => $('wmpPerm').classList.toggle('visible') },
    // estudio v137: en ESTUDIO la tecla de contexto es FONDO y abre lo mismo que la miniatura FONDO de la tira
    edit: { snap: 'btnEditSnap', rec: 'btnEditRec', hud: true, open: true, sourceLabel: 'FONDO', source: () => (window.flipEstudio && flipEstudio.abrirFondo ? flipEstudio.abrirFondo() : $('editFileInput').click()) },
    // (modulos v137) FLOW deja su barra propia: foto, video y girar son los suyos, detrás de la botonera común;
    // sus colores y su aura van en su consola (AJUSTES).
    sflow: { snap: 'btnSflowSnap', rec: 'btnSflowRec', hud: true, flip: 'btnSflowFlip' },
  };
  // WMP tiene dos mandos propios que no caben en la botonera común: reproducir o pausar el
  // archivo, y la pantalla completa. Van sobre su pantalla, abajo a la izquierda.
  const wmpArea = $('wmpArea');
  if (wmpArea) {
    const transport = el('div', { id: 'wmpTransport' }, `
      <button class="hw" id="wmpPlay" type="button" aria-label="Reproducir o pausar">${icon('play')}</button>
      <button class="hw" id="wmpFull" type="button" aria-label="Pantalla completa">${icon('full')}</button>`);
    document.body.appendChild(transport);
    const play = $('btnWmpPlayPause');
    const mirror = () => {
      $('wmpPlay').hidden = !play || play.disabled;
      const glyph = ((play && (play.querySelector('.btn-icon') || play).textContent) || '').trim();
      $('wmpPlay').querySelector('svg').outerHTML = icon(glyph === '⏸' ? 'pause' : 'play');
    };
    if (play) new MutationObserver(mirror).observe(play, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['disabled'] });
    mirror();
    $('wmpPlay').addEventListener('click', () => play && !play.disabled && play.click());
    $('wmpFull').addEventListener('click', () => $('btnWmpFull') && $('btnWmpFull').click());
  }
  const deckMain = deck.querySelector('.deck-main');
  const modeDeck = el('footer', { id: 'modeDeck' });
  document.body.appendChild(modeDeck);
  const deckVideo = {}, consoleOpen = {};
  for (const [tab, spec] of Object.entries(DECKS)) consoleOpen[tab] = !!spec.open;
  // (modulos v137: la botonera es la del módulo que se ve, también si vive sobre CAM: ESTAMPILLAS)
  const here = () => (typeof overlay === 'string' && overlay) || activeTab;
  const deckOf = () => (here() !== 'cam' && DECKS[here()]) || null;
  const deckRecording = spec => { if (spec.recording) return spec.recording(); const node = $(spec.rec || spec.shoot); return !!node && node.classList.contains('recording'); };
  const deckIsVideo = spec => (spec.video ? spec.video() : !!deckVideo[here()]);
  function paintDeck() {
    const spec = deckOf();
    if (!spec) return;
    const video = deckIsVideo(spec), recording = deckRecording(spec);
    document.body.classList.toggle('cam-video', video || recording);
    document.body.classList.toggle('is-recording', recording);
    $('deckModeSwitch').setAttribute('aria-checked', String(video));
    deckMain.querySelectorAll('[data-mode-label]').forEach(label => label.classList.toggle('is-on', (label.dataset.modeLabel === 'video') === video));
    $('deckShutter').setAttribute('aria-label', recording ? 'Detener la grabación' : video ? 'Grabar video' : 'Tomar foto');
    $('deckAdjust').setAttribute('aria-pressed', String(spec.pressed ? spec.pressed() : spec.hud ? !!consoleOpen[here()] : false));
    // (modulos v137) El reloj de la grabación, también en la pantallita (FLOW lo lleva en el rótulo de su botón).
    const recNode = recording && $(spec.rec || spec.shoot);
    const time = recNode ? ((recNode.querySelector('.btn-label') || {}).textContent || (recNode.querySelector('.btn-icon') || {}).textContent || '').trim() : '';
    if (/^\d\d:\d\d$/.test(time)) { $('lcdRecTime').textContent = 'REC ' + time; $('osdRecTime').textContent = time; $('deckRecTime').textContent = time; }
  }
  // La consola de un módulo (sus perillas) se abre y se cierra con AJUSTES, como en la cámara.
  function setConsole(tab, open) {
    if (!DECKS[tab] || !DECKS[tab].hud) return;
    consoleOpen[tab] = !!open;
    if (tab !== here()) return;
    document.documentElement.dataset.consola = open ? 'abierta' : 'cerrada';
    if (tab === 'scrash' && typeof _syncScrashHudVisibility === 'function') _syncScrashHudVisibility();
    if (tab === 'sono' && typeof _syncSonoLayoutVars === 'function') _syncSonoLayoutVars();
    if (tab === 'sflow') { document.documentElement.classList.toggle('flow-hud-closed', !open); if (window._sfSyncHudLayout) window._sfSyncHudLayout(); }
    if (window._editSyncHudLayout) window._editSyncHudLayout();
    window.dispatchEvent(new Event('resize'));
    paintDeck();
  }
  function syncDeck(tab) {
    const spec = tab !== 'cam' && DECKS[tab];
    document.body.classList.toggle('modo-pupitre', !!spec);
    if (!spec) {
      delete document.documentElement.dataset.consola;
      if (deckMain.parentElement !== deck) deck.insertBefore(deckMain, deck.querySelector('.rollo-pie'));
    } else {
      if (deckMain.parentElement !== modeDeck) modeDeck.appendChild(deckMain);
      document.documentElement.dataset.consola = !spec.hud || consoleOpen[tab] ? 'abierta' : 'cerrada';
      observa(spec);
    }
    document.body.classList.toggle('con-filtros', FILTROS.some(([key]) => key === tab) && tab !== 'portal');
    paintFiltros();
    // El botón de contexto: GIRAR la cámara o elegir la FUENTE (un archivo, el micrófono).
    $('deckAdjust').setAttribute('aria-label', 'Parámetros de ' + (tab === 'cam' ? 'la cámara' : $('shellModuleName').textContent));
    const context = $('deckFlip'), source = !!(spec && spec.source);
    context.querySelector('svg').outerHTML = icon(source ? 'folder' : 'flip');
    context.setAttribute('aria-label', source ? 'Elegir la fuente' : 'Cambiar entre cámara frontal y trasera');
    context.parentElement.querySelector('.hw-print').textContent = source ? (spec.sourceLabel || 'FUENTE') : '';   // (camara v137: GIRAR sin rótulo: el icono de flechas se lee solo)   // (estudio v137: sourceLabel)
    if (spec) paintDeck(); else syncMode();
  }
  // (los botones de un módulo que se arma tarde, como ESTAMPILLAS, se vigilan al entrar en él)
  const vigilados = new WeakSet();
  function observa(spec) {
    for (const id of [spec.toggle, spec.shoot, spec.snap, spec.rec]) {
      const node = id && $(id);
      if (!node || vigilados.has(node)) continue;
      vigilados.add(node);
      new MutationObserver(paintDeck).observe(node, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    }
  }
  for (const spec of Object.values(DECKS)) observa(spec);
  const flipMode = () => {
    const spec = deckOf();
    if (!spec) return btnMode.click();
    if (deckRecording(spec)) return;
    if (spec.toggle) $(spec.toggle).click(); else deckVideo[here()] = !deckVideo[here()];
    paintDeck();
  };
  $('deckModeSwitch').addEventListener('click', flipMode);
  deck.querySelector('.deck-mode .hw-print').addEventListener('click', event => {
    const label = event.target.closest('[data-mode-label]'), spec = deckOf();
    if (!label) return;
    const now = spec ? (deckIsVideo(spec) ? 'video' : 'foto') : camMode;
    if (label.dataset.modeLabel !== now) flipMode();
  });
  $('deckShutter').addEventListener('click', () => {
    const spec = deckOf();
    if (!spec) return btnShot.click();
    if (spec.shoot) return $(spec.shoot).click();
    $(deckRecording(spec) || deckVideo[here()] ? spec.rec : spec.snap).click();
  });
  $('deckFlip').addEventListener('click', () => { const spec = deckOf(); if (spec && spec.source) spec.source(); else if (spec && spec.flip && $(spec.flip)) $(spec.flip).click(); else _toggleCamera(); });
  $('deckAdjust').addEventListener('click', () => {
    const spec = deckOf();
    if (!spec) return _toggleCamEdit();
    if (spec.adjust) return spec.adjust();
    setConsole(here(), !consoleOpen[here()]);
  });

  // ── (modulos v137) La pantalla de cada módulo, a la medida de su sitio ──────
  // La botonera común mide lo que mide (con la fila de filtros, más): su alto va a --mode-deck-h y las pantallas
  // de los módulos acaban ahí (shell.css). En horizontal la botonera va en la columna de la derecha, como en la
  // cámara, y la pantalla ocupa todo el alto a la izquierda. Cada motor sigue calculando el tamaño de su lienzo a
  // su manera; después, aquí, el lienzo se encaja entero (sin recortar ni deformar) en la caja de su pantalla.
  const LANDSCAPE = matchMedia('(orientation: landscape) and (max-height: 540px)');
  // (v173) La cámara con el teléfono acostado: mandos en columnas a los lados y la imagen a todo el alto.
  const camaraDeCanto = () => LANDSCAPE.matches && document.body.classList.contains('camara-un-nivel');
  const ENCAJE = { ascii: ['asciiArea', 'asciiCanvas'], scrash: ['scrashArea', 'scrashCanvas'], sono: ['sonoArea', 'sonoCanvas'], wmp: ['wmpArea', 'wmpCanvas'] };
  let deckH = -1;
  function medirModeDeck() {
    // (en horizontal la botonera ocupa la columna entera: lo que cuenta es desde su primera fila hasta el pie)
    const r = modeDeck.getBoundingClientRect(), first = [...modeDeck.children].find(c => !c.classList.contains('grano'));
    const h = document.body.classList.contains('modo-pupitre') && r.height ? Math.round(LANDSCAPE.matches && first ? r.bottom - first.getBoundingClientRect().top + 6 : r.height) : 0;
    if (h && h !== deckH) { deckH = h; document.documentElement.style.setProperty('--mode-deck-h', h + 'px'); encajar(); }
  }
  function encajar() {
    const tab = typeof activeTab === 'string' ? activeTab : '', pair = ENCAJE[tab];
    if (!pair || !document.body.classList.contains('modo-pupitre')) return;
    const area = $(pair[0]), canvas = $(pair[1]);
    if (!area || !canvas || !canvas.width || !canvas.height) return;
    // WMP: su pantalla acaba donde empieza su consola (console.css usa --wmpHUD-h, que no siempre llegaba a medirse
    // y la consola, más alta, tapaba la imagen y su pantalla completa). Se mide aquí, y solo se escribe si cambia.
    if (tab === 'wmp') {
      const hud = $('wmpHUD'), hh = hud && getComputedStyle(hud).display !== 'none' ? Math.round(hud.getBoundingClientRect().height) : 0;
      if (hh && document.documentElement.style.getPropertyValue('--wmpHUD-h') !== hh + 'px') { document.documentElement.style.setProperty('--wmpHUD-h', hh + 'px'); return encajarLuego(); }
    }
    if (tab === 'ascii' && document.body.classList.contains('ascii-edit') && !LANDSCAPE.matches) return;   // (su panel va dentro de la pantalla)
    if (tab === 'wmp' && (document.fullscreenElement || document.body.classList.contains('wmp-pseudo-full'))) return;
    const box = area.getBoundingClientRect(), cs = getComputedStyle(area);
    const w = box.width - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    const h = box.height - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
    if (w < 40 || h < 40) return;
    let cw = w, ch = h;
    if (tab !== 'wmp') { const k = canvas.width / canvas.height; if (w / h > k) cw = h * k; else ch = w / k; }   // (WMP llena su pantalla: así lo dibuja)
    cw = Math.floor(cw); ch = Math.floor(ch);
    if (canvas.style.width !== cw + 'px') canvas.style.width = cw + 'px';
    if (canvas.style.height !== ch + 'px') canvas.style.height = ch + 'px';
    // WMP: reproducir y pantalla completa, en la franja de debajo de su imagen (nunca encima de ella).
    const transport = tab === 'wmp' && $('wmpTransport');
    if (transport) { transport.style.top = Math.round(box.top + h + 4) + 'px'; transport.style.left = Math.round(box.left + 10) + 'px'; }
  }
  // (lo que observan los ResizeObserver se mide y se escribe en el cuadro siguiente, y solo si cambió: escribir
  //  dentro del aviso cambia el tamaño de lo observado y Safari lo da por error de página)
  let encajePendiente = 0;
  const encajarLuego = () => { if (encajePendiente) return; encajePendiente = requestAnimationFrame(() => { encajePendiente = 0; medirModeDeck(); encajar(); }); };
  new ResizeObserver(encajarLuego).observe(modeDeck);
  for (const [areaId] of Object.values(ENCAJE)) { const area = $(areaId); if (area) new ResizeObserver(encajarLuego).observe(area); }
  addEventListener('resize', encajarLuego);
  if (typeof relayout === 'function') { const relayoutBase = relayout; relayout = function () { const r = relayoutBase.apply(this, arguments); encajar(); return r; }; }
  if (typeof window._scrashResizeCanvas === 'function') { const base = window._scrashResizeCanvas; window._scrashResizeCanvas = function () { const r = base.apply(this, arguments); encajar(); return r; }; }

  // Cuadros por segundo y batería, a la pantallita.
  const fpsSource = $('fps');
  if (fpsSource) new MutationObserver(() => { $('lcdFps').textContent = fpsSource.textContent.toUpperCase(); }).observe(fpsSource, { childList: true, characterData: true, subtree: true });
  if (navigator.getBattery) {
    navigator.getBattery().then(battery => {
      const paint = () => {
        const node = $('lcdBatt');
        node.hidden = false;
        node.querySelectorAll('i').forEach((bar, index) => bar.classList.toggle('on', battery.level > index / 4 + 0.05));
      };
      paint();
      battery.addEventListener('levelchange', paint);
    }).catch(() => {});
  }

  // ── Banda superior ──────────────────────────────────────────────────────────
  $('shellSettings').addEventListener('click', () => {
    openLauncher(false);
    _toggleFlipSettings(true);
  });
  const micSource = $('btnMicMobile'), audioSource = $('btnAudioIO');
  _ensureFlipSettingsUI();
  const mic = el('button', { type: 'button', id: 'shellMic', class: 'flip-settings-pill', 'aria-label': 'Micrófono' }, 'Micrófono');
  $('flipSettingsAudio').prepend(mic);
  if (micSource) {
    $('shellMic').addEventListener('click', () => micSource.click());
    const mirror = () => {
      const on = micSource.classList.contains('active') || micSource.classList.contains('pending');
      mic.classList.toggle('is-on', on);
      mic.classList.toggle('active', on);
      mic.setAttribute('aria-pressed', String(on));
    };
    new MutationObserver(mirror).observe(micSource, { attributes: true, attributeFilter: ['class'] });
    mirror();
  } else $('shellMic').hidden = true;
  if (audioSource) $('shellAudio').addEventListener('click', () => audioSource.click());
  else $('shellAudio').hidden = true;

  // Qué módulo se ve: los del motor, o uno propio de la carcasa (Portal vive sobre CAM).
  const overlays = {};
  let overlay = '';
  const currentModule = () => overlay || activeTab;
  function openLauncher(open) {
    const restoreFocus = !open && launcher.contains(document.activeElement);
    launcher.classList.toggle('is-open', open);
    $('shellModule').setAttribute('aria-expanded', String(open));
    if (restoreFocus) $('shellModule').focus({ preventScroll: true });
    // Con el lanzador abierto un rato nadie mira la cámara: descansa (rest.js).
    if (window.flipRest) flipRest[open ? 'hold' : 'release']('launcher');
    if (open) {
      const here = currentModule(), mode = modeOf(here)[0];
      $('launcherClose').setAttribute('aria-label', 'Volver a ' + $('shellModuleName').textContent);
      $('launcherClose').focus({ preventScroll: true });
      launcher.querySelectorAll('.launcher-card').forEach(card => card.classList.toggle('is-on', card.dataset.mode === mode));
      for (const spec of MODES) {
        const last = lastOf(spec);
        for (const sub of launcher.querySelectorAll('[data-mode="' + spec[0] + '"] .launcher-sub')) {
          const key = sub.dataset.module, on = key === here && !(key === 'sono' && document.body.hasAttribute('data-sono-casete'));
          sub.classList.toggle('is-on', on);
          sub.setAttribute('aria-pressed', String(on));
          const remembered = !on && key === last && spec[0] !== mode;
          sub.toggleAttribute('data-last-mode', remembered);
          sub.setAttribute('aria-label', sub.textContent + (remembered ? ' · última usada' : ''));
        }
      }
    }
  }
  function goModule(key, casete = false) {
    if (key === 'fusion' || key === 'estampillas') key = 'cam';   // (estudio-uno: lo retirado —FUSIÓN, ESTAMPILLAS— cae a la cámara)
    try { localStorage.setItem('flip.modo.' + modeOf(key)[0], key); } catch (_) {}
    const cambiaVista = key === 'sono' && casete !== document.body.hasAttribute('data-sono-casete');
    if (key === currentModule() && !cambiaVista && !window._flipTabPending) return;
    if (overlay && overlays[overlay]) { const leaving = overlay; overlay = ''; overlays[leaving].exit(); }
    if (overlays[key]) {
      if (activeTab !== overlays[key].tab) switchTab(overlays[key].tab);
      overlay = key;
      overlays[key].enter();
      syncTab(activeTab);
    } else if (activeTab !== key || cambiaVista || window._flipTabPending) switchTab(key, casete);
    else syncTab(activeTab);
  }
  $('shellBack').addEventListener('click', () => {
    if (document.body.classList.contains('cam-edit-open')) _toggleCamEdit(false);
    goModule('cam');
    $('shellModule').focus({ preventScroll: true });
  });
  $('shellModule').addEventListener('click', () => openLauncher(true));
  $('launcherClose').addEventListener('click', () => openLauncher(false));
  launcher.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const keys = [...launcher.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled)')]
      .filter(node => node.getClientRects().length);
    const edge = event.shiftKey ? keys[0] : keys.at(-1);
    if (document.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? keys.at(-1) : keys[0]).focus();
  });
  launcher.addEventListener('click', event => {
    const puerta = event.target.closest('button[data-puerta]');
    if (puerta) { openLauncher(false); abreEstudio(); return; }   // (cerrado: si se vuelve atrás desde ESTUDIO, la app está como se dejó)
    if (event.target.closest('#launcherSono')) { openLauncher(false); goModule('sono', true); return; }
    const sub = event.target.closest('button[data-module]');
    if (sub) { openLauncher(false); goModule(sub.dataset.module); }
  });
  // ESTUDIO (estudio-uno): su página. Antes de irse se guarda dónde se estaba (para volver ahí al regresar) y, si se
  // le pide algo, el encargo de un solo uso del contrato (sessionStorage 'flip.estudio2.entra': foto, estampilla,
  // textura o proyecto), que la página lee y borra al arrancar.
  // (al irse, el paso de atrás de la sesión no se deshace: su history.back() cancelaría la ida; sesion.js lo mira)
  function abreEstudio(entra) {
    window.flipSaliendo = true;
    try { flipSesion.guarda(); } catch (_) {}
    try { if (entra) sessionStorage.setItem('flip.estudio2.entra', JSON.stringify(entra)); else sessionStorage.removeItem('flip.estudio2.entra'); } catch (_) {}
    location.assign(PUERTAS.estudio);
  }
  // Una foto o un video (Blob, tal cual) a ESTUDIO: se guarda en sus fotos (flip-estudio2/fotos, con flipProyectos,
  // que llega a demanda) y la página crea con él un proyecto nuevo. Sin dónde guardarlo (sin IndexedDB) no se va: lo dice.
  // (un RAW entra por la foto que trae adentro: estudio2/crudo.js, a demanda)
  async function deRaw(file) {
    if (!/\.(dng|cr2|cr3|crw|nef|nrw|arw|sr2|srf|raf|orf|rw2|rwl|pef|srw|x3f|iiq|3fr|fff|erf|mef|mos|kdc|dcr|gpr)$/i.test(file?.name || '')) return file;
    await _flipEnsure(['estudio2/crudo.js']);
    const r = await flipCrudo.abre(file);
    return new File([r.blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' });
  }
  async function abreEstudioConFoto(blob, nombre) {
    try { blob = await deRaw(blob); } catch (_) { (typeof flipToast === 'function' ? flipToast : hint)('Este RAW no trae su foto adentro. Pásalo a JPEG o TIFF.', 3600); return false; }
    const video = /^video\//.test((blob && blob.type) || '');
    try {
      if (typeof flipProyectos === 'undefined' && typeof _flipEnsure === 'function') await _flipEnsure(['estudio2/proyectos.js']);
      const P = typeof flipProyectos !== 'undefined' ? flipProyectos : null;
      if (!P || await P.inicia() !== 'idb') throw Error('sin base');
      const fotoId = await P.guardaFoto(blob);
      const entra = { que: 'foto', fotoId, nombre: String(nombre || '').replace(/\.[a-z0-9]{1,5}$/i, '').slice(0, 60) };
      if (video) entra.medio = 'video';
      abreEstudio(entra);
      return true;
    } catch (_) {
      (typeof flipToast === 'function' ? flipToast : hint)(video ? 'No se pudo llevar el video a ESTUDIO.' : 'No se pudo llevar la foto a ESTUDIO.', 3200);   // (también sobre la portada)
      return false;
    }
  }
  // «FOTO O VIDEO» de la portada sin cámara y «USAR UN ARCHIVO» de la puerta de cámara: el selector del aparato y, con
  // lo elegido, a ESTUDIO. Sin elegir nada, todo sigue donde estaba (y la cámara no se pide).
  // (las extensiones de RAW, solo sin pantalla táctil: en Android cambiarían la galería por el explorador de archivos)
  const fotoEstudio = el('input', { type: 'file', id: 'estudioFoto', accept: 'image/*,video/*' + (matchMedia('(any-pointer: coarse)').matches ? '' : ',.dng,.cr2,.cr3,.crw,.nef,.nrw,.arw,.sr2,.srf,.raf,.orf,.rw2,.rwl,.pef,.srw,.x3f,.iiq,.3fr,.fff,.erf,.mef,.mos,.kdc,.dcr,.gpr'), hidden: '' });
  document.body.appendChild(fotoEstudio);
  fotoEstudio.addEventListener('change', () => {
    const file = fotoEstudio.files && fotoEstudio.files[0];
    fotoEstudio.value = '';
    if (file) abreEstudioConFoto(file, file.name);
  });
  const abreEstudioFoto = () => fotoEstudio.click();
  addEventListener('pageshow', event => { if (event.persisted) window.flipSaliendo = false; });   // (de vuelta desde la caché de atrás)

  // ── Botoneras de los demás módulos: mismos mandos, iconos propios ───────────
  const KIND = { FOTO: 'cam', VIDEO: 'video', SNAP: 'dot', REC: 'rec', STOP: 'stop', SHARE: 'share', EDIT: 'sliders', FILE: 'folder', CHOOSE: 'folder',
    RESET: 'reset', MIC: 'mic', CAPTURE: 'cam', FULL: 'full', CAM: 'cam', FLIP: 'flip', GLITCH: 'bolt', PLAY: 'play', PAUSE: 'pause' };
  const GLYPH = { '▶': 'play', '⏸': 'pause', '●': 'dot', '⏺': 'rec', '⏹': 'stop', '💾': 'folder', '📷': 'cam', '🎥': 'video', '📂': 'folder', '↑': 'share', '↺': 'reset', '⚙': 'sliders', '🎙': 'mic', '⛶': 'full', '🔄': 'flip', '⚡': 'bolt' };
  function dress(root) {
    root.querySelectorAll('.btn').forEach(button => {
      const glyph = button.querySelector('.btn-icon');
      if (!glyph) return;
      const text = glyph.textContent.trim();
      const label = (button.querySelector('.btn-label')?.textContent || '').trim().toUpperCase();
      const kind = /^\d\d:\d\d$/.test(text) ? 'timer' : (KIND[label] || GLYPH[text] || 'dot');
      if (button.dataset.kind !== kind) {
        button.dataset.kind = kind;
        glyph.style.setProperty('--icon', kind === 'timer' ? 'none' : iconMask(kind));
      }
    });
  }
  ['flipBottomNav', 'barSflow', 'barEdit', 'barStage', 'barAscii', 'barSono', 'barWmp', 'barScrash', 'barUpload'].forEach(id => {
    const bar = $(id);
    if (!bar) return;
    dress(bar);
    let queued = false;
    new MutationObserver(() => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; dress(bar); }); })
      .observe(bar, { subtree: true, childList: true, characterData: true });
  });

  // Las teclas de fuente de EDIT traían un emoji delante del nombre: en una tecla sobra.
  document.querySelectorAll('.edit-src-pill, .edit-add-btn').forEach(key => {
    const text = key.textContent.replace(/^[^\p{L}+]+/u, '').trim();
    if (text && text !== key.textContent) key.textContent = text;
  });

  // ── Etiquetas de los ajustes, en el idioma de la app ────────────────────────
  const WORDS = { ENGRAVE: 'GRABADO', INK: 'TINTA', DETAIL: 'DETALLE', PAPER: 'PAPEL', PALETTE: 'PALETA', FRAME: 'MARCO', CNTR: 'CONTRASTE', CONTRAST: 'CONTRASTE',
    RESO: 'RESONANCIA', SENSITIVITY: 'SENSIBILIDAD', 'LINE WIDTH': 'GROSOR', LOCK: 'FIJACIÓN', GLOW: 'RESPLANDOR', STABILITY: 'ESTABILIDAD', SCAN: 'BARRIDO', GHOST: 'FANTASMA',
    DITHER: 'TRAMADO', TINT: 'TINTE', SOFT: 'SUAVIDAD', TONE: 'TONO', SHARP: 'NITIDEZ', NOISE: 'RUIDO', STAMP: 'FECHA', DENSITY: 'DENSIDAD', FLOW: 'FLUJO',
    CONTOUR: 'CONTORNO', MOTION: 'MOVIMIENTO', SIZE: 'TAMAÑO', FILL: 'RELLENO', SMOOTH: 'SUAVIZADO', MIX: 'MEZCLA', THRESH: 'UMBRAL', DIM: 'FONDO', TRAIL: 'ESTELA',
    'RESET ALL': 'QUITAR TODAS', RESET: 'RESTABLECER', STICKERS: 'PEGATINAS', ZOOM: 'ZOOM', FPS: 'CUADROS/S' };
  function translate(root) {
    root.querySelectorAll('[class$="-lbl"], .sfh-lbl, .zoom-label, .ac-title, button, label[for]').forEach(node => {
      if (node.children.length) return;
      const word = WORDS[node.textContent.trim().toUpperCase()];
      if (word && node.textContent.trim() !== word) node.textContent = word;
    });
  }
  [$('palettes'), $('sflowHUD')].filter(Boolean).forEach(sheet => {
    translate(sheet);
    let busy = false;
    new MutationObserver(() => { if (busy) return; busy = true; queueMicrotask(() => { translate(sheet); busy = false; }); }).observe(sheet, { subtree: true, childList: true, characterData: true });
  });

  // ── FLOW: los ajustes se pliegan para dejar sitio a la imagen ───────────────
  // (modulos v137) Se abren y se cierran con AJUSTES de la botonera común, como en los demás módulos (ya no hay
  // ficha encima de la imagen). Sus colores y su aura, que iban en su barra propia, pasan a su consola.
  const flowArea = $('sflowArea'), flowHud = $('sflowHUD');
  if (flowArea && flowHud) {
    document.documentElement.classList.add('flow-hud-closed');
    const COLORES = { palette: 'Color de la paleta', white: 'Blanco', green: 'Verde', cyan: 'Cian', orange: 'Naranja' };
    document.querySelectorAll('[data-sflow-color]').forEach(b => b.setAttribute('aria-label', COLORES[b.dataset.sflowColor] || b.dataset.sflowColor));
    for (const id of ['sflowColorWrap', 'sflowAuraWrap']) { const wrap = $(id); if (wrap) flowHud.insertBefore(wrap, $('btnSflowReset')); }
  }

  // ── El carrete ───────────────────────────────────────────────────────────────
  // Disparas y vas al carrete a verla. Toda toma, foto o video, cae sola en el carrete de FLIP
  // (carrete.js) y la tecla TOMA lo abre: ahí están todas. No se elige qué se guarda ni hay pasos en
  // medio. Además sale sola al aparato por la vía que este tenga sin trámite: la carpeta elegida una vez
  // (sin avisos) o una descarga (Android y computadora). En iPhone una página no puede escribir en Fotos:
  // la toma se queda en el carrete y a Fotos se lleva con la hoja de compartir (una, con todas las nuevas).
  let last = null, roll = [], cur = null, batch = null, sureAt = 0, dir = null, asked = false;
  const hasRoll = () => typeof flipCarrete !== 'undefined';
  const bajaSola = () => !(typeof flipAudioSettings !== 'undefined' && flipAudioSettings && flipAudioSettings.saveMode === 'roll');
  const iOS = () => typeof _IS_IOS !== 'undefined' && _IS_IOS;
  const fileOf = row => new File([row.blob], row.filename, { type: row.blob.type });
  const esToma = blob => !!blob && /^(image|video)\//.test(blob.type || '');
  // Fuera de FLIP, sola: 'carpeta', 'descarga' o '' (se queda solo en el carrete: iPhone, o una carpeta
  // que espera su permiso hasta el próximo toque).
  async function sacar(blob, filename) {
    if (dir) {
      if (await flipCarrete.carpeta.escribir(blob, filename)) return 'carpeta';
      globalThis.flipTelemetria?.evento('guardado',{resultado:'falla',via:'carpeta'});
      const estado = await flipCarrete.carpeta.estado();
      if (estado && estado.permiso === 'prompt') { dir.permiso = 'prompt'; return ''; }
      // (la carpeta ya no está o no deja escribir: no se insiste con ella)
      await flipCarrete.carpeta.quitar(); dir = null;
    }
    if (bajaSola()) { _downloadBlob(blob, filename); return 'descarga'; }
    return '';
  }
  const _pesoToma = n => (n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : Math.round(n / 1048576) + ' MB');
  const originalSave = saveBlob;
  saveBlob = async function (blob, filename) {
    globalThis.flipTelemetria?.guardando(blob, blob?.type === 'image/jpeg' && /^flip_stage_/.test(filename));
    // El carrete guarda la toma ya sellada: lo que enseña es lo que se comparte.
    try { blob = await _sealFlipVideo(blob); } catch (_) {}
    let thumb = '';
    try { thumb = remember(blob, filename) || ''; } catch (_) {}
    if (!hasRoll() || !esToma(blob)) {
      // (sin carrete, una toma que se cerró al salir espera a que la app vuelva a verse, como antes: oculta no puede bajar)
      if (document.visibilityState === 'hidden' && typeof whenVisible === 'function') await whenVisible();
      return originalSave.call(this, blob, filename);
    }
    let fuera = '', card = null, lleno = false;
    // Con la app en segundo plano (una toma que se cerró al salir): primero al carrete, que no depende de estar
    // a la vista y sobrevive a que el sistema descarte la pestaña; sale del teléfono cuando la app vuelve.
    if (document.visibilityState === 'hidden' && typeof whenVisible === 'function') {
      try { card = await flipCarrete.add(blob, filename, thumb, false); if (last && last.blob === blob) last.id = card.id; }
      catch (error) { globalThis.flipTelemetria?.error(error,'carrete'); }
      if (card) {
        globalThis.flipTelemetria?.evento('guardado',{resultado:'ok',via:'carrete'});
        await syncRoll();
        await whenVisible();
        try { fuera = await sacar(blob, filename); } catch (error) { globalThis.flipTelemetria?.error(error,'carrete'); }
        if (fuera) { try { await flipCarrete.saved([card.id]); } catch (_) {} globalThis.flipTelemetria?.evento('guardado',{resultado:'ok',via:fuera}); }
        await syncRoll();
        return;
      }
      await whenVisible();
    }
    try { fuera = await sacar(blob, filename); } catch (error) { globalThis.flipTelemetria?.error(error,'carrete'); }
    try { card = await flipCarrete.add(blob, filename, thumb, !!fuera); if (last && last.blob === blob) last.id = card.id; }
    catch (error) { lleno = error?.message === 'lleno'; globalThis.flipTelemetria?.error(error,'carrete'); }
    globalThis.flipTelemetria?.evento('guardado',{resultado:card?'ok':'falla',via:'carrete'});
    if (fuera) globalThis.flipTelemetria?.evento('guardado',{resultado:'ok',via:fuera});
    // (ni cupo en el carrete ni salida sola: pasa en iPhone con el carrete lleno de tomas que no han ido a Fotos)
    if (!card && !fuera) { flipToast('El carrete está lleno: lleva tomas a Fotos o borra algunas. Esta se bajó aparte.', 4200); _downloadBlob(blob, filename); globalThis.flipTelemetria?.evento('guardado',{resultado:'ok',via:'descarga'}); }
    // Salió del teléfono pero no entró al carrete: se dice dónde quedó (si no, parecía que la toma se había perdido).
    else if (!card) {
      const donde = fuera === 'carpeta' ? 'tu carpeta' : 'Descargas', pesa = blob.size > flipCarrete.MAX_BYTES;
      flipToast(pesa ? `Esta toma pesa ${_pesoToma(blob.size)} y no cabe en el carrete. Está en ${donde}.`
        : lleno ? `El carrete está lleno. Esta toma está en ${donde}.` : `Esta toma no entró al carrete. Está en ${donde}.`, 5200);
    }
    await syncRoll();
  };
  function remember(blob, filename) {
    if (!blob || !/^(image|video)\//.test(blob.type || '')) return '';
    if (last) URL.revokeObjectURL(last.url);
    last = { blob, filename, url: URL.createObjectURL(blob), video: /^video\//.test(blob.type), at: new Date() };
    const button = $('deckGallery'), face = button.querySelector('b');
    let thumbUrl = '';
    button.classList.add('has-shot');
    button.classList.toggle('is-video', last.video);
    if (last.video) {
      // La miniatura de un video es lo que había en el visor al terminar.
      try {
        const thumb = document.createElement('canvas');
        const shown = { ascii: 'asciiCanvas', scrash: 'scrashCanvas', sono: 'sonoCanvas', wmp: 'wmpCanvas', edit: 'editCanvas', sflow: 'sflowCanvas' }[activeTab];
        const source = (shown && $(shown)) || display;
        thumb.width = 120; thumb.height = Math.round(120 * source.height / source.width);
        thumb.getContext('2d').drawImage(source, 0, 0, thumb.width, thumb.height);
        thumbUrl = thumb.toDataURL('image/jpeg', 0.7);
        face.style.backgroundImage = `url(${thumbUrl})`;
      } catch (_) { face.style.backgroundImage = ''; }
    } else face.style.backgroundImage = `url(${last.url})`;
    button.classList.remove('pop');
    void button.offsetWidth;
    button.classList.add('pop');
    return thumbUrl;
  }
  // Lo que hay en el carrete (la tecla TOMA enseña la última; no lleva cuentas de nada).
  async function syncRoll() {
    if (!hasRoll()) return;
    try { roll = await flipCarrete.list(); } catch (_) { roll = []; }
    const button = $('deckGallery');
    if (roll.length && !last) { button.classList.add('has-shot'); button.classList.toggle('is-video', roll[0].video); button.querySelector('b').style.backgroundImage = roll[0].thumb ? `url(${roll[0].thumb})` : ''; }
    if (!roll.length && !last) button.classList.remove('has-shot');
    if (viewer.classList.contains('is-open')) paintRoll();
  }
  // Las primeras tomas pendientes, ya leídas y hechas archivo: la hoja de compartir tiene que abrirse
  // en el mismo toque, sin esperar a leer nada (y no acepta montones: de diez en diez como mucho).
  async function prepareBatch() {
    batch = null;
    if (!hasRoll() || !navigator.canShare) return;
    const pending = roll.filter(c => !c.saved).slice(0, 10), rows = (await Promise.all(pending.map(c => flipCarrete.get(c.id).catch(() => null)))).filter(Boolean);
    let files = rows.map(fileOf), ids = rows.map(r => r.id);
    while (files.length > 1 && !navigator.canShare({ files })) { files = files.slice(0, Math.ceil(files.length / 2)); ids = ids.slice(0, files.length); }
    if (files.length && navigator.canShare({ files })) batch = { files, ids };
  }
  function paintRoll() {
    const strip = $('viewerRoll'), pending = roll.filter(c => !c.saved).length, on = roll.length > 0;
    strip.hidden = !on;
    strip.innerHTML = roll.map(c => `<button type="button" role="option" class="${c.video ? 'es-video' : ''}" data-toma="${c.id}" aria-selected="${cur && cur.id === c.id}" aria-label="${c.video ? 'Video' : 'Foto'}" style="${c.thumb ? `background-image:url(${c.thumb})` : ''}"></button>`).join('');
    // Lo único que puede faltar por salir de FLIP: en iPhone, llevarlas a Fotos (una hoja con todas las
    // nuevas); con carpeta, las que esperaban su permiso. Donde todo sale solo, esta fila no existe.
    const all = $('viewerAll'), row = $('viewerAllRow'), cuantas = pending === 1 ? 'la que falta' : 'las ' + pending + ' que faltan';
    row.hidden = !pending;
    all.textContent = iOS() ? (pending === roll.length ? 'Guardar todo en Fotos' : `Guardar en Fotos ${pending === 1 ? 'la nueva' : 'las ' + pending + ' nuevas'}`) : dir ? `Pasar ${cuantas} a ${dir.nombre}` : `Bajar ${cuantas}`;
    $('viewerDelete').hidden = !(cur && cur.id != null);
    $('viewerDelete').textContent = 'Borrar';
    $('viewerSave').textContent = on ? 'Bajar' : 'Guardar otra vez';
    // La carpeta: se elige una vez y desde entonces las tomas se escriben ahí solas, sin descarga ni aviso.
    $('viewerFolderRow').hidden = !(hasRoll() && flipCarrete.carpeta.disponible());
    $('viewerFolder').textContent = dir ? 'se guardan solas en: ' + dir.nombre : 'guardar en una carpeta';   // (textos v137: más corto)
    $('viewerFolderOff').hidden = !dir;
    prepareBatch();
  }
  function stageShow(vista = false) {
    const stage = $('viewerStage');
    stage.innerHTML = '';
    if (!cur) { $('viewerMeta').textContent = ''; return; }
    const node = document.createElement(cur.video ? 'video' : 'img');
    node.src = cur.url;
    if (cur.video) { node.controls = true; node.playsInline = true; node.loop = true; node.autoplay = true; }
    else node.alt = 'Toma hecha con FLIP';
    stage.appendChild(node);
    if (vista && viewer.classList.contains('is-open')) {
      const toma = cur.blob, esVideo = cur.video;
      node.addEventListener(esVideo ? 'loadeddata' : 'load', () => {
        if (cur?.blob !== toma || !viewer.classList.contains('is-open')) return;
        globalThis.flipTelemetria?.evento('vio', {tipo: esVideo ? 'video' : 'foto'});
        if (!esVideo) window.flipGuia?.vista(toma);
      }, {once:true});
    }
    const card = cur.id != null ? roll.find(c => c.id === cur.id) : null;
    // (en iPhone una descarga va a Archivos, no a Fotos: a Fotos se llega con COMPARTIR, y por eso ahí no se ofrece BAJAR)
    const comparte = !!(navigator.canShare && navigator.canShare({ files: [fileOf(cur)] }));
    // Solo lo que hace falta saber: en iPhone, cómo llega a Fotos; sin carrete, dónde quedó.
    // (textos v137: sin nombre de archivo ni peso: nadie decide con eso)
    $('viewerMeta').textContent = iOS() ? (!card || !card.saved ? 'Compartir › Guardar imagen la lleva a Fotos' : '') : card ? '' : 'guardado en Descargas';
    $('viewerShare').hidden = !comparte;
    $('viewerSave').hidden = iOS() && comparte && !!card;
  }
  // Enseña una toma del carrete (la lee de su almacén) o, sin carrete, la última.
  async function pick(id) {
    if (cur && cur.own) URL.revokeObjectURL(cur.url);
    cur = null;
    if (id != null && last && last.id === id) cur = { ...last, own: false };
    else if (id != null) { const row = await flipCarrete.get(id).catch(() => null); if (row) cur = { id: row.id, blob: row.blob, filename: row.filename, url: URL.createObjectURL(row.blob), video: /^video\//.test(row.type), own: true }; }
    if (!cur && last) cur = { ...last, own: false };
    stageShow(true);
    if (viewer.classList.contains('is-open')) paintRoll();
  }
  async function openViewer(open) {
    viewer.classList.toggle('is-open', open);
    // Mientras se mira una toma, la cámara descansa (rest.js).
    if (window.flipRest) flipRest[open && (last || roll.length) ? 'hold' : 'release']('viewer');
    if (!open) { window.flipGuia?.cerrarCarrete(); $('viewerStage').innerHTML = ''; if (cur && cur.own) URL.revokeObjectURL(cur.url); cur = null; return; }
    if (last) { cur = { ...last, own: false }; stageShow(true); }                 // la última, al instante
    paintRoll();
    if (!last && roll.length) await pick(roll[0].id);
  }
  async function markSaved(ids) {
    if (!hasRoll() || !ids.length) return;
    try { await flipCarrete.saved(ids); } catch (_) {}
    await syncRoll();
    stageShow();
  }
  $('deckGallery').addEventListener('click', () => {
    if (last || roll.length) openViewer(true);
    else if (document.body.dataset.tab === 'cam') hint('Aquí aparecerán tus fotos y videos.');
    else flipToast('Aquí aparecerán tus fotos y videos.');
  });
  $('viewerClose').addEventListener('click', () => openViewer(false));
  $('viewerRoll').addEventListener('click', event => { const key = event.target.closest('[data-toma]'); if (key) pick(Number(key.dataset.toma)); });
  $('viewerSave').addEventListener('click', () => { if (!cur) return; _downloadBlob(cur.blob, cur.filename); if (cur.id != null) markSaved([cur.id]); });
  $('viewerShare').addEventListener('click', async () => {
    if (!cur) return;
    const id = cur.id;
    try { await navigator.share({ files: [fileOf(cur)] }); if (id != null) markSaved([id]); } catch (_) {}
  });
  // Borrar pide confirmarlo con un segundo toque (una toma sin guardar no vuelve).
  $('viewerDelete').addEventListener('click', async () => {
    if (!cur || cur.id == null) return;
    const key = $('viewerDelete'), now = performance.now();
    if (now - sureAt > 2600 || key.dataset.de !== String(cur.id)) { sureAt = now; key.dataset.de = String(cur.id); key.textContent = '¿Borrar? Toca otra vez'; return; }
    sureAt = 0;
    const id = cur.id;
    if (last && last.id === id) { URL.revokeObjectURL(last.url); last = null; }
    try { await flipCarrete.remove([id]); } catch (_) {}
    await syncRoll();
    if (roll.length) await pick(roll[0].id); else openViewer(false);
  });
  // Las que todavía no han salido de FLIP, a la carpeta o a Descargas.
  async function pasar() {
    const done = [];
    for (const c of roll.filter(c => !c.saved)) {
      const row = await flipCarrete.get(c.id).catch(() => null);
      if (!row) continue;
      let via = '';
      try { via = dir || bajaSola() ? await sacar(row.blob, row.filename) : (_downloadBlob(row.blob, row.filename), 'descarga'); } catch (_) {}
      if (via) done.push(c.id);
      if (via === 'descarga') await new Promise(resolve => setTimeout(resolve, 320));   // (el navegador corta las descargas en ráfaga)
    }
    await markSaved(done);
  }
  // El permiso de la carpeta solo se puede pedir dentro de un toque, y el navegador puede volver a pedirlo
  // al abrir FLIP otro día. true: se puede escribir. Si la persona dice que no, la carpeta se deja.
  async function permisoCarpeta() {
    if (!dir) return false;
    if (dir.permiso === 'granted') return true;
    asked = true;
    if (await flipCarrete.carpeta.pedir() === 'granted') { dir.permiso = 'granted'; return true; }
    await flipCarrete.carpeta.quitar(); dir = null;
    return false;
  }
  // En iPhone: UNA hoja de compartir con todas las nuevas (ahí está «Guardar imágenes», que las lleva a Fotos).
  $('viewerAll').addEventListener('click', async () => {
    if (!roll.some(c => !c.saved)) return;
    if (iOS() && batch && batch.files.length) {
      const ids = batch.ids.slice();
      try { await navigator.share({ files: batch.files }); await markSaved(ids); }
      catch (error) { if (!error || error.name !== 'AbortError') flipToast('No se pudo abrir la hoja de compartir. Prueba toma por toma.', 3600); }
      return;
    }
    await permisoCarpeta();
    await pasar();
    paintRoll();
  });
  $('viewerFolder').addEventListener('click', async () => {
    const estado = await flipCarrete.carpeta.elegir();
    if (!estado) return;
    dir = estado; asked = true;
    await pasar();
    paintRoll();
  });
  $('viewerFolderOff').addEventListener('click', async () => { await flipCarrete.carpeta.quitar(); dir = null; paintRoll(); });
  // Con carpeta y el permiso por renovar: se pide en el primer toque de la visita (una vez) y pasan a la
  // carpeta las tomas que esperaban.
  document.addEventListener('click', async () => {
    if (!dir || asked || dir.permiso === 'granted') return;
    await permisoCarpeta();
    await pasar();
    if (viewer.classList.contains('is-open')) paintRoll();
  }, true);
  if (hasRoll()) flipCarrete.carpeta.estado().then(estado => { dir = estado; }).catch(() => {});
  syncRoll();

  // El sonido y la vibración de las teclas viven en feel.js.
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (viewer.classList.contains('is-open')) openViewer(false);
    else if (launcher.classList.contains('is-open')) openLauncher(false);
    // Las hojas que suben desde abajo también se cierran con Escape (teclado de escritorio).
    else if (document.querySelector('.flip-settings-panel.open')) _toggleFlipSettings(false);
    else if (typeof camEditOpen !== 'undefined' && camEditOpen) _toggleCamEdit(false);
  });

  // ── Enganches con el motor ──────────────────────────────────────────────────
  const applyCam = _applyCamState;
  _applyCamState = function () {
    const result = applyCam.apply(this, arguments);
    syncCam();
    return result;
  };
  const switchTo = switchTab;
  switchTab = function (tab) {
    // Un módulo propio de la carcasa se cierra al cambiar de pestaña por cualquier vía.
    if (overlay && overlays[overlay] && tab !== overlays[overlay].tab) { const leaving = overlay; overlay = ''; overlays[leaving].exit(); }
    const result = switchTo.apply(this, arguments);
    syncTab(tab);
    return result;
  };
  function syncTab(tab) {
    if (window.flipRollo && document.body.dataset.tab !== tab) flipRollo.cancelMode($('shellLcd'));
    document.body.dataset.tab = tab;
    const key = currentModule();
    const entry = MODULES.find(m => m[0] === key), mode = modeOf(key);
    // La tecla de Modos identifica la herramienta que se está usando.
    const casete = key === 'sono' && document.body.hasAttribute('data-sono-casete');
    const moduleName = casete || key === 'cam' || mode[4].length === 1 ? mode[1] : (mode[4].find(([id]) => id === key)?.[1] || entry?.[1] || String(key).toUpperCase());
    $('shellBack').hidden = key === 'cam';
    const closeSettings = $('btnCamEditClose');
    closeSettings.textContent = key === 'portal' ? '‹ PORTAL' : '‹ Cámaras';
    closeSettings.setAttribute('aria-label', key === 'portal' ? 'Volver a PORTAL' : 'Volver a cámaras');
    $('shellModuleName').textContent = moduleName;
    $('shellModule').querySelector('svg').outerHTML = icon(mode[3]);
    $('shellModule').setAttribute('aria-label', 'Abrir Modos · ' + moduleName);
    document.body.dataset.modo = mode[0];
    syncGrupo();
    syncDeck(key);   // (modulos v137: el módulo que se ve, también si vive sobre CAM)
    if (tab === 'cam') { syncCam(); if (deckOf()) paintDeck(); else syncMode(); requestAnimationFrame(measureDeck); }
    else {
      // En los demás módulos la pantallita conserva el nombre del módulo real.
      $('lcdLook').textContent = moduleName;
      $('lcdFps').textContent = entry ? entry[2].toUpperCase().slice(0, 22) : '';
    }
  }
  syncTab(typeof activeTab === 'string' ? activeTab : 'cam');
  syncCam();
  syncMode();
  measureDeck();
  window.flipShell = {
    hint, syncCam, syncTab, measureDeck, openLauncher, openViewer, icon, el, goModule, pickCam,
    // (estudio-uno) ESTUDIO, su página: abrirla con un encargo del contrato, con una foto o un video, o con el selector.
    abreEstudio, abreEstudioConFoto, abreEstudioFoto, deRaw,
    // El carrete abierto en una toma (la que se acaba de sacar en ESTUDIO · IDENTIDAD).
    async verToma(id) { await syncRoll(); if (!last && !roll.length) return; await openViewer(true); if (roll.some(c => c.id === id)) await pick(id); },
    module: currentModule, mode: () => modeOf(currentModule())[0], modes: MODES,
    // La consola de perillas de un módulo: abrirla o cerrarla, y saber si lo está.
    console: (open, tab = here()) => setConsole(tab, open), consoleOpen: (tab = here()) => !DECKS[tab] || !DECKS[tab].hud || !!consoleOpen[tab],
    // Registra un módulo que vive sobre una pestaña del motor: { tab, enter(), exit() }.
    overlay(key, spec) { overlays[key] = spec; },
    onLook(handler) { lookHandlers.push(handler); },
    looks, lookLabel, readout, cameraStrip,
  };

  // Nombres de las fichas grandes (v166), en este orden: el nombre entero en UN renglón a 10 px; si no cabe, a 9 px;
  // si tampoco, la ficha se ensancha lo justo (la foto con ella) hasta 1.5 veces la base; y solo como último
  // recurso, dos renglones (data-nombre-dos). La ficha nunca baja de la base. Cada nombre se mide una vez por texto
  // y letra (y la medida se guarda por texto: una ficha nueva con el mismo nombre no se vuelve a medir).
  const medidasNombre = new Map();
  function ajustaNombres(teclas, base) {
    // (primero se lee todo, luego se mide de una vez lo que falta y al final se escribe: una maquetación por paso,
    //  no una por ficha; la tira de Cámaras lleva casi cien)
    const vistas = [], nuevas = [], piel = document.body.dataset.piel;
    for (const key of teclas) {
      // (el nombre: el <span> de las fichas de cámara; en las de favorito, su <strong>)
      const name = key.querySelector(':scope > strong') || key.querySelector(':scope > span');
      if (!name || !name.getClientRects().length) continue;
      vistas.push(key);
      // (la letra solo cambia con la piel: sin estilos calculados para lo ya medido)
      if (key.__nombre?.texto === name.textContent && key.__nombre.piel === piel) continue;
      const font = getComputedStyle(name);
      const firma = name.textContent + '|' + font.fontFamily + '|' + font.fontWeight + '|' + font.letterSpacing;
      // (lo que la ficha pone alrededor del nombre: su relleno y el del rótulo)
      const resto = parseFloat(getComputedStyle(key).paddingLeft) + parseFloat(getComputedStyle(key).paddingRight)
        + parseFloat(font.paddingLeft) + parseFloat(font.paddingRight) + 1;
      const guardada = medidasNombre.get(firma);
      if (guardada) key.__nombre = { texto: name.textContent, piel, n10: Math.ceil(guardada[0] + resto), n9: Math.ceil(guardada[1] + resto) };
      else nuevas.push({ key, name, firma, resto, piel });
    }
    if (nuevas.length) {
      for (const { name } of nuevas) name.style.setProperty('width', 'max-content', 'important');
      for (const size of ['10px', '9px']) {
        for (const { name } of nuevas) name.style.setProperty('font-size', size, 'important');
        for (const n of nuevas) n[size] = n.name.getBoundingClientRect().width;
      }
      for (const { name } of nuevas) { name.style.removeProperty('font-size'); name.style.removeProperty('width'); }
      for (const n of nuevas) {
        medidasNombre.set(n.firma, [n['10px'], n['9px']]);
        n.key.__nombre = { texto: n.name.textContent, piel, n10: Math.ceil(n['10px'] + n.resto), n9: Math.ceil(n['9px'] + n.resto) };
      }
    }
    for (const key of vistas) {
      const { n10, n9 } = key.__nombre, tope = base * 1.5;
      const chico = n10 > base, ancho = n9 > base ? Math.min(n9, tope) : 0, dos = n9 > tope;
      const valor = ancho ? ancho + 'px' : '';
      if (key.style.getPropertyValue('--ficha-nombre') !== valor) valor ? key.style.setProperty('--ficha-nombre', valor) : key.style.removeProperty('--ficha-nombre');
      key.toggleAttribute('data-nombre-ancho', !!ancho);
      key.toggleAttribute('data-nombre-chico', chico);
      key.toggleAttribute('data-nombre-dos', dos);
    }
  }

  // Al encajar una tira, deja 16 px de la ficha que sigue. Se mide cuando
  // cambia el ancho o la lista, nunca al pintar un cuadro de la cámara.
  // (v166) Opciones: `ficha` puede ser una función del ancho; `nombres`, las tiras de fichas grandes (la base no
  // baja nunca, los nombres según ajustaNombres y la primera pantalla según encuadra); `piezas`, las piezas de
  // ancho propio que pueden ir de 44 a 56 px (las pegatinas) para dejar el asomo en 12–20.
  function cameraStrip(row, opciones = {}) {
    const { items = () => [...row.children], llenar = false, tramo = null, minimo = () => 1, piso = 44, nombres = false, piezas = '' } = opciones;
    opciones.ficha = opciones.ficha || 0;
    row.dataset.camTira = '';
    let muestraBordes = true, reposo = 0;
    // Lo que asoma de la pieza cortada en una orilla (0 si ninguna queda cortada).
    const asoman = () => {
      const caja = row.getBoundingClientRect(), v = { izq: 0, der: 0 };
      for (const key of items()) {
        const r = key.getBoundingClientRect();
        if (!r.width || (r.right <= caja.left + .5 && r.left >= caja.right - .5)) continue;
        if (r.left < caja.left - .5 && r.right > caja.left + .5) v.izq = Math.max(v.izq, r.right - caja.left);
        if (r.left < caja.right - .5 && r.right > caja.right + .5) v.der = Math.max(v.der, caja.right - r.left);
      }
      return v;
    };
    // El degradado de cada orilla cubre siempre lo que asoma de la pieza cortada: 16 px de ordinario (8 a la
    // izquierda a medio recorrer) y, si asoma más —una ficha ancha a la vista, el final de una tira—, lo que asome.
    // Nunca un corte en seco.
    const degradados = () => {
      const corte = muestraBordes && row.dataset.borde ? asoman() : { izq: 0, der: 0 };
      for (const [lado, prop, propio] of [['izq', '--borde-izq', row.dataset.borde === 'ambos' ? 8 : 16], ['der', '--borde-der', 16]]) {
        const v = corte[lado];
        const valor = v > propio + .5 ? Math.ceil(v) + 'px' : '';
        if (row.style.getPropertyValue(prop) !== valor) valor ? row.style.setProperty(prop, valor) : row.style.removeProperty(prop);
      }
    };
    const bordes = event => {
      // (v173: de canto —el teléfono acostado— una tira que baja lleva su degradado arriba y abajo, no a los lados)
      const maxV = row.scrollHeight - row.clientHeight;
      const vertical = maxV > 1 && camaraDeCanto();
      if (vertical) {
        const arriba = row.scrollTop > 1, abajo = row.scrollTop < maxV - 1;
        const v = arriba && abajo ? 'ambos' : arriba ? 'arriba' : abajo ? 'abajo' : '';
        if ((row.dataset.bordeV || '') !== v) { if (v) row.dataset.bordeV = v; else delete row.dataset.bordeV; }
        if (row.dataset.borde) row.dataset.borde = '';
        return;
      }
      if (row.dataset.bordeV) delete row.dataset.bordeV;
      const max = row.scrollWidth - row.clientWidth;
      const izq = muestraBordes && row.scrollLeft > 1, der = muestraBordes && row.scrollLeft < max - 1;
      const borde = izq && der ? 'ambos' : izq ? 'izquierdo' : der ? 'derecho' : '';
      if (row.dataset.borde !== borde) row.dataset.borde = borde;
      clearTimeout(reposo);
      // (en las orillas de la tira y en su parada de apertura, en el acto; a medio deslizar, cuando se detiene)
      if (!event || row.scrollLeft < 1 || row.scrollLeft > max - 1 || Math.abs(row.scrollLeft - (row.__abre ?? -9)) < 1) degradados();
      else {
        row.style.removeProperty('--borde-izq');
        row.style.removeProperty('--borde-der');
        reposo = setTimeout(degradados, 140);
      }
    };
    // R3 · La primera pantalla de una tira de fichas grandes (la que se ve al abrir: desde la ficha entera de la orilla
    // izquierda). Con fichas de base: tres enteras y 16 px de la cuarta, por construcción. Si cae una ficha ensanchada
    // a la vista, las enteras se ensanchan hasta un 15 % para dejar el asomo en 12–20 px; si ni así, el asomo queda
    // como caiga, de 12 px o más y bajo el degradado (si asomaba menos de 12, la que asoma sale de la vista y asoma la
    // anterior, con 16 px bajo la orilla).
    function encuadra() {
      if (!nombres || !row.clientWidth) return;
      const teclas = items().filter(key => key.getClientRects().length);
      for (const key of teclas) if (key.style.getPropertyValue('--ficha-extra')) key.style.removeProperty('--ficha-extra');
      const caja = row.getBoundingClientRect(), w = row.clientWidth, max = row.scrollWidth - w;
      const pos = teclas.map(key => { const r = key.getBoundingClientRect(); return { key, l: r.left - caja.left, r: r.right - caja.left }; });
      const tope = (parseFloat(row.style.getPropertyValue('--cam-ficha')) || 0) * .15;
      // (cuánto ensanchar cada entera: si asoma más de 20, lo justo para dejarlo en 16; si menos de 12, la que asoma
      //  sale de la vista y queda cortada la entera de al lado, con 16 px bajo la orilla)
      const ensancha = (asomo, n) => asomo > 20 ? Math.min(tope, (asomo - 16) / n)
        : asomo < 12 && n * tope > asomo + 8 + 12 ? Math.min(tope, (asomo + 8 + 16) / n) : 0;
      if (max > 1 && row.scrollLeft > 1 && row.scrollLeft > max - 1) {
        // Al final de la tira (la ventana que abre con la puesta al final): lo mismo, del lado izquierdo.
        const c = pos.findIndex(p => p.l < -.5 && p.r > .5), enteras = pos.filter(p => p.l >= -.5 && p.r <= w + .5);
        const delta = c >= 0 && enteras.length ? ensancha(pos[c].r, enteras.length) : 0;
        if (delta > .05) {
          for (const p of enteras) p.key.style.setProperty('--ficha-extra', delta.toFixed(2) + 'px');
          row.scrollLeft = row.scrollWidth;
        }
      } else {
        const i0 = pos.findIndex(p => p.l >= -.5), c = pos.findIndex((p, i) => i0 >= 0 && i >= i0 && p.r > w + .5);
        if (i0 >= 0 && c > i0) {
          const enteras = pos.slice(i0, c);
          const anchas = pos.slice(i0, c + 1).some(p => p.key.hasAttribute('data-nombre-ancho'));
          const delta = anchas ? ensancha(w - pos[c].l, enteras.length) : 0;
          if (delta > .05) for (const p of enteras) p.key.style.setProperty('--ficha-extra', delta.toFixed(2) + 'px');
        }
      }
      row.__abre = row.scrollLeft;
      bordes();
    }
    // Las piezas de ancho propio (pegatinas) se ajustan entre 44 y 56 px para que, al abrir, lo que asoma de la
    // siguiente quede en 12–20 px (16 si se puede): la que asoma puede ser cualquiera de las que siguen. Si con 8 px
    // entre piezas no hay ancho que cuadre, las piezas van a 56 y el hueco crece lo justo (nunca menos de 8).
    function ajustaPiezas(teclas, w) {
      if (!piezas || row.scrollLeft > 1 || row.scrollWidth <= w + 1) return;
      const caja = row.getBoundingClientRect(), g0 = parseFloat(getComputedStyle(row).columnGap) || 8;
      const vis = teclas.map(key => ({ key, box: key.getBoundingClientRect() })).sort((a, b) => a.box.left - b.box.left);
      const s = vis.findIndex(({ box }) => box.right > caja.right + .5);
      if (s < 0) return;
      const v = caja.right - vis[s].box.left;
      if (v >= 12 && v <= 20) return;
      const flexibles = vis.filter(({ key }) => key.matches(piezas));
      if (!flexibles.length) return;
      const actual = flexibles[0].box.width;
      let mejor = null;
      for (let t = 1; t < vis.length; t++) {
        const antes = vis.slice(0, t).filter(({ key }) => key.matches(piezas)).length;
        if (!antes) continue;
        const falta = caja.right - 16 - vis[t].box.left;
        const ancho = actual + falta / antes;
        if (ancho >= 44 && ancho <= 56 && (!mejor || mejor.hueco > g0 || Math.abs(ancho - 52) < Math.abs(mejor.ancho - 52))) mejor = { ancho, hueco: g0 };
        const hueco = g0 + (falta - antes * (56 - actual)) / t;
        if (!mejor && hueco >= 8 && hueco <= 16) mejor = { ancho: 56, hueco };
      }
      if (!mejor) return;
      row.style.setProperty('--cam-pieza', mejor.ancho.toFixed(2) + 'px');
      if (mejor.hueco !== g0) row.style.setProperty('--cam-hueco', mejor.hueco.toFixed(2) + 'px');
    }
    function encaja() {
      const w = row.clientWidth - (parseFloat(getComputedStyle(row).paddingLeft) || 0);   // (sin el aire de la tira)
      if (!w) return;
      const ficha = typeof opciones.ficha === 'function' ? opciones.ficha(w) : opciones.ficha;
      const fija = ancho => {
        const valor = ancho + 'px';
        if (row.style.getPropertyValue('--cam-ficha') !== valor) row.style.setProperty('--cam-ficha', valor);
        return ancho;
      };
      if (ficha && nombres) {
        // R1 · la ficha de la tira es la base (tres enteras y 16 px de la cuarta) y nunca baja de ella; R2 · los
        // nombres; R3 · la primera pantalla.
        const teclas = items().filter(key => key.getBoundingClientRect().width);
        fija(ficha);
        ajustaNombres(teclas, ficha);
        muestraBordes = true;
        encuadra();
        return;
      }
      if (ficha) {
        if (piezas) { row.style.removeProperty('--cam-pieza'); row.style.removeProperty('--cam-hueco'); }
        const teclas = items().filter(key => key.getBoundingClientRect().width);
        const gap = parseFloat(getComputedStyle(row).columnGap) || 8;
        const asomo = 16;
        // (lo que lleva su ancho propio —muestras, pegatinas, ranuras— cuenta con su caja)
        const propias = tramo ? teclas.filter(key => !tramo(key)) : [];
        const propio = propias.reduce((total, key) => total + key.getBoundingClientRect().width + gap, 0);
        const caben = (teclas.length - propias.length) * (ficha + gap) - gap + propio <= w;
        muestraBordes = !llenar || !caben;
        // Algunas tiras piden más mandos enteros que los que deja su ficha de diseño:
        // la ficha se angosta para darlos, nunca por debajo de su piso.
        let enteras = Math.max(1, Math.floor((w - asomo) / (ficha + gap) + 1e-6), minimo(teclas));
        while (enteras > 1 && (w - asomo) / enteras - gap < piso) enteras--;
        const ancho = Math.max(44, caben ? (llenar && teclas.length ? (w + gap) / teclas.length - gap : ficha)
          : (w - asomo) / enteras - gap);
        fija(ancho);
        // La rueda ocupa dos fichas y algunos controles tienen un ancho
        // propio. Ajusta el borde de reposo con las cajas que sí se pintaron.
        if (tramo && row.scrollLeft < 1 && row.scrollWidth > w + 1) {
          const borde = row.getBoundingClientRect().right;
          const visuales = teclas.map(key => ({ key, box: key.getBoundingClientRect() })).sort((a, b) => a.box.left - b.box.left);
          const siguiente = visuales.findIndex(({ box }) => box.right > borde + .5);
          if (siguiente > 0) {
            const avance = visuales.slice(0, siguiente).reduce((total, { key }) => total + tramo(key), 0);
            // (sin pasar de vez y media la ficha: un ancho propio grande no estira las demás)
            if (avance) fija(Math.min(ancho * 1.5, Math.max(44, ancho + (borde - 16 - visuales[siguiente].box.left) / avance)));
          }
        }
        ajustaPiezas(teclas, w);
      }
      bordes();
    }
    encaja.encuadra = encuadra;
    encaja.pide = () => pide();
    row.__encaja = encaja;
    // (lo que cambie solo —el ancho, la lista— se encaja una vez por cuadro, antes de pintar)
    let pendiente = 0;
    const pide = () => { if (!pendiente) pendiente = requestAnimationFrame(() => { pendiente = 0; encaja(); }); };
    const observer = new ResizeObserver(pide);
    observer.observe(row);
    new MutationObserver(records => {
      if (records.some(r => r.type === 'attributes' || [...r.addedNodes, ...r.removedNodes].some(n => n.nodeType === 1))) pide();
    }).observe(row, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    row.addEventListener('scroll', bordes, { passive: true });
    return encaja;
  }

  function mountCameraNav() {
    const body = document.body;
    const context = el('section', { id: 'cameraContext', 'aria-label': 'Contexto de cámara', hidden: '' });
    const home = el('div', { id: 'cameraHome' });
    const picker = el('div', { id: 'cameraChoose', hidden: '' });
    const color = el('div', { id: 'cameraColor', hidden: '' });
    const favorites = el('div', { id: 'cameraFavorites', hidden: '', 'aria-label': 'Favoritos' });
    const colorKey = el('button', { id: 'cameraColorOpen', type: 'button', hidden: '',
      'aria-controls': color.id, 'aria-label': 'Colores de la cámara' }, '<i aria-hidden="true"></i>');
    const familyKey = el('div', { id: 'cameraFamily', role: 'tablist', 'aria-label': 'Familias de cámaras' });
    const sectionKey = el('button', { id: 'cameraSection', type: 'button', hidden: '',
      'aria-controls': 'csSections', 'aria-expanded': 'false' });
    const favKey = el('button', { type: 'button', class: 'nav-strip-action', 'aria-controls': favorites.id }, 'Favoritos');
    const favHome = el('button', { type: 'button', class: 'nav-strip-action', id: 'cameraFavOpen',
      'aria-controls': favorites.id, 'aria-label': 'Favoritos', hidden: '' }, '<i aria-hidden="true">★</i><small>favs</small>');
    const quick = el('div', { id: 'cameraQuick', hidden: '' });
    const rail = el('div', { class: 'nav-rail', id: 'navRail' });
    const selector = el('button', { id: 'navCameraToggle', type: 'button', 'aria-controls': 'cameraHome cameraChoose cameraColor cameraFavorites navPicker palettes',
      'aria-expanded': 'false', 'aria-label': 'Cámaras' }, icon('cam') + '<span>cámaras</span>' + icon('chev', 'class="cam-chevron"'));
    const dialog = el('dialog', { class: 'nav-dialog', id: 'navPicker', 'aria-labelledby': 'navTitle' });
    const currentKey = el('button', { type: 'button', 'data-nav-open': 'variants', 'data-feel': 'key', 'aria-haspopup': 'dialog',
      'aria-controls': dialog.id, 'aria-expanded': 'false' }, icon('layers'));
    const allKey = el('button', { type: 'button', class: 'nav-strip-action', 'data-nav-all': '', 'aria-controls': 'navStrip', 'aria-expanded': 'false' }, '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M2 2h7v7H2zm9 0h7v7h-7zM2 11h7v7H2zm9 0h7v7h-7z"/></svg>');
    // (v166 bandeja: «Ver todas» lleva su rótulo bajo el icono, como las fichas)
    allKey.insertAdjacentHTML('beforeend', '<span>todas</span>');
    const previousKey = el('button', { type: 'button', class: 'nav-strip-tile', 'data-nav-previous': '', 'data-feel': 'key', hidden: '' }, '<i aria-hidden="true"></i><b>Anterior</b>');
    const panel = el('section', { class: 'nav-panel' }, '<h2 id="navTitle" tabindex="-1"></h2><div class="nav-content" tabindex="0"></div>');
    dialog.append(panel);
    const strip = el('div', { class: 'nav-strip', id: 'navStrip' });
    const stripItems = el('div', { class: 'nav-strip-items', role: 'group', tabindex: '0' });
    strip.append(stripItems);
    const params = $('palettes');
    const closeParams = $('btnCamEditClose');
    deck.insertBefore(context, deckMain);
    const familyTabs = [...groups.querySelectorAll('[data-group]')];
    const tabGroup = new Map(familyTabs.map(tab => [tab, tab.dataset.group]));
    familyKey.append(...familyTabs);
    picker.append(familyKey, allKey, strip);
    stripItems.append(groups);
    rail.append(currentKey);
    // (v181 · directo: las versiones de la cámara puesta —STD | LGCY— y DREAMCAM van a la vista en el reposo, a un toque)
    const versions = el('div', { id: 'cameraVersions', role: 'group', 'aria-label': 'Versiones de la cámara', hidden: '' });
    const dreamKey = el('button', { id: 'cameraDream', type: 'button', 'data-feel': 'key', 'aria-pressed': 'false', hidden: '' }, '<span>dreamcam</span>');
    // (si las teclas propias de una cámara no caben enteras, «opciones» las abre todas en la banda)
    const optionsKey = el('button', { id: 'cameraOptionsOpen', type: 'button', 'data-feel': 'key', 'aria-controls': 'cameraQuick', hidden: '' }, '<span>opciones</span>');
    home.append(versions, rail, colorKey, dreamKey, favHome, optionsKey, quick);
    const paramAnchor = document.createComment('parámetros fuera de cámara');
    params.before(paramAnchor);
    context.append(selector, home, picker, color, favorites, dialog, params);
    params.prepend(sectionKey);
    for (const key of familyTabs) {
      key.dataset.navOpen = key.dataset.group;
      key.setAttribute('aria-controls', 'navStrip');
    }

    const title = panel.firstElementChild, content = title.nextElementSibling;
    const labels = new Map(GROUPS);
    const variantsOf = family => CAM_FAMILIES[family].variants.filter(v => !v.oculta);
    const isFilm = family => !!CAM_FAMILIES[family].porVariante;
    const variantName = (family, variant) => variantsOf(family).find(v => v.id === variant)?.label;
    const cameraId = ({ family, variant }) => isFilm(family) ? family + ':' + variant : family;
    const cameraName = ({ family, variant }) => {
      const name = CAM_FAMILIES[family].displayLabel || CAM_FAMILIES[family].label;
      const look = variantName(family, variant);
      return isFilm(family) && look ? look : name;
    };
    const sameLook = (family, variant) => family === camFamily && (!variant || variant === camVariant);
    const variantArt = { AUTO03: ['DAY', 'FLASH', 'NIGHT'], ESCANER: ['PLANA', 'CONTINUA'] };
    const variantPhoto = (family, id) => variantArt[family]?.includes(id)
      ? `url('./body/look-${family}-${id}.webp')` : '';
    const catalog = [...looks.querySelectorAll('.look[data-family]')].map(tile => ({
      family: tile.dataset.family, variant: tile.dataset.variant, group: tile.dataset.group,
      label: tile.querySelector('span').textContent, photo: lookPhoto(tile.dataset.family, tile.dataset.variant),
    }));
    // Los looks de un cajón, en el orden del catálogo: cada película de FILM y cada variante a la vista de las
    // demás cámaras (en CLON, los looks a la mano), con el rótulo de su ficha. La tira de Cámaras entera y el
    // deslizamiento del visor salen de aquí: lo que una enseña es lo que el otro recorre.
    const looksDe = group => catalog.filter(c => c.group === group).flatMap(cam => isFilm(cam.family) ? [cam]
      : variantsOf(cam.family).map(v => ({ ...cam, variant: v.id, label: cam.label + ' · ' + v.label })));
    // (CLON · NUEVO es «crear uno», no un look: va en la tira, no en el recorrido)
    const esLook = look => !(look.family === 'CLON' && look.variant === 'NUEVO');
    let current, previous, opener, browsing = groupOf(camFamily), view = 'reposo', from = 'reposo', favoritesFrom = 'reposo';
    let stripCatalog, sectionList = false, ultimaSeccion = '', todas = true;   // (Cámaras abre con todas a la vista; la tecla la recoge en tira)
    // ── v166 · «la bandeja» ──
    // En reposo la banda es la de la v165 (44 px). Al abrir Cámaras, Favoritos, Variantes (y el catálogo de
    // «Ver todas») o Parámetros crece hacia ARRIBA (filas de 44 / 56 px y la ficha grande con foto y nombre) sobre
    // el hueco que deja la imagen: la caja de #camDeck y la de la imagen no cambian. Si no cabe en el hueco va
    // encima de la imagen mientras está abierta, con el suelo de la piel; al cerrarse no queda nada encima.
    const familyRows = new Map();
    const livePhotos = new Map(), fichasBase = new Map(), extras = new Set();
    const fichas = row => [...row.querySelectorAll('button, label.pixel-tinta')];
    // La ficha grande (Cámaras, Favoritos, Variantes): de diseño 106 × 86 a partir de 380 px de ancho y
    // 96 × 70 debajo; la tira la ensancha lo justo para dejar tres enteras y 16 px de la cuarta (114 y 102).
    // Una tira con pocas fichas usa ese mismo ancho: todas las fichas grandes miden lo mismo.
    const fichaGrande = w => {
      const diseno = innerWidth >= 380 ? 106 : 96, enteras = Math.max(1, Math.floor((w - 16) / (diseno + 8)));
      return Math.max(diseno, (w - 16) / enteras - 8);
    };
    const tramoNombre = key => key.hasAttribute('data-nombre-ancho') ? 0 : 1;
    const tiraGrande = (row, items) => cameraStrip(row, { ficha: fichaGrande, items, tramo: tramoNombre, nombres: true });
    // Una tira abre en su principio; si la ficha puesta quedaría fuera, la trae de golpe al borde izquierdo
    // (sin animación). Se llama al abrir, nunca al pintar un cuadro.
    function aLaVistaEn(row, key) {
      if (!key || !row.clientWidth || !key.getClientRects().length) return;
      const a = key.getBoundingClientRect(), b = row.getBoundingClientRect();
      // (v173: de canto la tira baja de arriba abajo: la puesta, arriba del todo, o la ventana del final)
      if (camaraDeCanto() && row.scrollHeight > row.clientHeight + 1) {
        if (a.top < b.top - .5 || a.bottom > b.bottom - 16 + .5) row.scrollTop = Math.max(0, a.top - b.top + row.scrollTop);
        row.__encaja?.();
        return;
      }
      if (a.left < b.left - .5 || a.right > b.right - 16 + .5) {
        // (la puesta a la orilla izquierda; si entre las últimas no puede llegar ahí, la ventana que empieza en la
        //  primera ficha desde la que la puesta queda entera y con sitio para el asomo de la siguiente)
        const desde = x => x - b.left + row.scrollLeft, derecha = desde(a.right), max = row.scrollWidth - row.clientWidth;
        let x = desde(a.left);
        if (x > max + .5) {
          const inicios = [...row.querySelectorAll('button')].filter(n => n.getClientRects().length)
            .map(n => desde(n.getBoundingClientRect().left)).sort((p, q) => p - q);
          x = inicios.find(i => derecha - i <= row.clientWidth - 12) ?? x;
        }
        row.scrollLeft = Math.max(0, x);
      }
      // (la primera pantalla, donde haya quedado: R3 de cameraStrip)
      row.__encaja?.encuadra?.();
    }
    const encajaCamaras = tiraGrande(stripItems, () => fichas(stripItems));
    const encajaFicha = tiraGrande(content, () => fichas(content));
    // (las teclas propias de una cámara —los filtros del cajón— van en la fila de abajo de Variantes, junto a ‹)
    const guarda = el('div', { hidden: '' });
    deck.append(guarda);
    const extrasRow = el('div', { class: 'nav-extras', id: 'cameraExtras', role: 'group', 'aria-label': 'Teclas de la cámara' });
    panel.append(extrasRow);
    const encajaExtras = cameraStrip(extrasRow, { ficha: 96, items: () => fichas(extrasRow) });
    // La barra permite recorrer también una familia larga en un solo contacto.
    // El deslizamiento sobre las miniaturas sigue funcionando de forma nativa.
    function barraDeTira(row, host, nombre) {
      const bar = el('span', { class: 'cam-strip-range', role: 'scrollbar', 'aria-orientation': 'horizontal',
        'aria-controls': row.id, 'aria-label': nombre, 'aria-valuemin': '0', 'aria-valuemax': '100',
        'aria-valuenow': '0', hidden: '' });
      host.append(bar);
      const sync = () => {
        const max = row.scrollWidth - row.clientWidth;
        bar.hidden = max < 2 || !row.clientWidth;
        if (!bar.hidden) {
          const percent = row.scrollLeft / max * 100;
          bar.style.setProperty('--avance', percent + '%');
          bar.setAttribute('aria-valuenow', Math.round(percent));
        }
      };
      // (v166: una lista nueva se cuenta en el acto; lo que cambia de estilo dentro de la tira —anchos de ficha,
      //  nombres—, una vez por cuadro)
      let pendiente = 0;
      const pide = () => { if (!pendiente) pendiente = requestAnimationFrame(() => { pendiente = 0; sync(); }); };
      new ResizeObserver(sync).observe(row);
      new MutationObserver(records => records.some(r => r.type === 'childList' || r.attributeName === 'hidden') ? sync() : pide())
        .observe(row, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'hidden'] });
      row.addEventListener('scroll', sync, { passive: true });
      const pointToScroll = x => {
        const box = bar.getBoundingClientRect();
        const fraction = Math.min(1, Math.max(0, (x - box.left - 4) / (box.width - 8)));
        row.scrollLeft = fraction * (row.scrollWidth - row.clientWidth);
      };
      bar.addEventListener('click', event => {
        if (event.detail) pointToScroll(event.clientX);
      });
      bar.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0) return;
        event.preventDefault();
        row.focus({ preventScroll: true });
        bar.setPointerCapture(event.pointerId);
        row.dataset.camArrastre = '';
        pointToScroll(event.clientX);
      });
      bar.addEventListener('pointermove', event => {
        if (bar.hasPointerCapture(event.pointerId)) pointToScroll(event.clientX);
      });
      bar.addEventListener('pointerup', event => {
        if (bar.hasPointerCapture(event.pointerId)) pointToScroll(event.clientX);
      });
      bar.addEventListener('lostpointercapture', () => {
        delete row.dataset.camArrastre;
        sync();
      });
    }
    stripItems.id = 'cameraTiles';
    content.id = 'cameraOptions';
    barraDeTira(stripItems, strip, 'Recorrer cámaras');
    barraDeTira(content, panel, 'Recorrer fichas');
    const quickItems = () => fichas(quick).filter(key => !key.closest('[hidden]'));
    const encajaRapidas = cameraStrip(quick, { items: quickItems });
    // Los avisos de una misma vuelta (versión, estrella, teclas propias…) se atienden juntos, una vez y antes de pintar.
    let reposoPedido = false;
    const pideReposo = () => {
      if (reposoPedido) return;
      reposoPedido = true;
      requestAnimationFrame(() => { reposoPedido = false; encajaReposo(); });
    };
    const homeObserver = new ResizeObserver(encajaReposo);
    homeObserver.observe(home);
    const homeChanges = new MutationObserver(pideReposo);
    const trackHome = { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] };
    homeChanges.observe(home, trackHome);
    homeChanges.observe(favorites, trackHome);
    // (la estrella ocupa sitio en cuanto se puede poner)
    const starChanges = new MutationObserver(records => { if (records.some(r => r.target.matches('.ges-estrella'))) pideReposo(); });
    for (const node of [home, favorites]) starChanges.observe(node, { subtree: true, attributes: true, attributeFilter: ['disabled'] });
    new ResizeObserver(encajaFavoritos).observe(favorites);
    new MutationObserver(encajaFavoritos).observe(favorites, trackHome);

    // (v166 bandeja: Favoritos abierto lleva sus fichas grandes, con foto y nombre, a todo el ancho; VARIOS
    //  y la estrella van abajo, junto a ‹. En reposo la fila sigue con sus fichas de 44 px)
    let encajaFavs = null;
    function encajaFavoritos() {
      if (favorites.hidden || !favorites.clientWidth) return;
      const row = favorites.querySelector('.ges-favs');
      if (!row) return;
      row.style.removeProperty('width');
      encajaFavs ||= cameraStrip(row, { ficha: w => view === 'favoritos' ? fichaGrande(w) : 0,
        items: () => [...row.querySelectorAll('.ges-fav')], tramo: tramoNombre, nombres: true });
      encajaFavs();
    }

    // v181 · directo ─ qué cabe en el reposo. Las versiones van como segmentos si caben enteras; si no (o si son
    // muchas), una tecla con el nombre de la puesta abre su cuadrícula. Devuelve lo que ocupan de más, en px.
    const naturales = new Map();
    const idNatural = firma => firma + '|' + body.dataset.piel + '|' + (document.documentElement.dataset.tono || '') + '|' + (document.fonts?.status || '');
    // (se muestran solo para medirlas, una vez por rótulo: el vigía de la fila ve cada cambio de «hidden», y
    //  esconder y mostrar en cada vuelta lo haría girar sin fin. Sin abreviar: se guarda el ancho del nombre entero.
    //  Las que falten se miden juntas, con un solo cálculo de estilos)
    function mideNaturales(pares) {
      const faltan = pares.filter(([, firma]) => !naturales.has(idNatural(firma)));
      if (!faltan.length) return;
      const antes = faltan.map(([key]) => [key.hidden, key.hasAttribute('data-abreviada')]);
      for (const [key] of faltan) { key.hidden = false; key.removeAttribute('data-abreviada'); key.setAttribute('data-midiendo', ''); }
      const anchos = faltan.map(([key]) => Math.ceil(key.getBoundingClientRect().width));
      faltan.forEach(([key, firma], i) => {
        key.removeAttribute('data-midiendo');
        if (antes[i][1]) key.setAttribute('data-abreviada', '');
        key.hidden = antes[i][0];
        if (anchos[i]) naturales.set(idNatural(firma), anchos[i]);
      });
    }
    function anchoNatural(key, firma) {
      mideNaturales([[key, firma]]);
      return naturales.get(idNatural(firma)) || 44;
    }
    const pon = (node, oculto) => { if (node.hidden !== oculto) node.hidden = oculto; };
    function repartoDirecto(fast, favs, fastAncho) {
      const list = isFilm(camFamily) ? [] : variantsOf(camFamily), deCanto = camaraDeCanto();
      const firma = camFamily + ':' + list.map(v => v.id + v.label).join(',');
      if (versions.dataset.firma !== firma) {
        versions.dataset.firma = firma;
        versions.replaceChildren(...(list.length > 1 && list.length < 5 ? list : []).map(v => {
          const key = el('button', { type: 'button', 'data-version': v.id, 'data-feel': 'slide' });
          key.textContent = v.label;
          return key;
        }));
      }
      for (const key of versions.children) {
        const on = String(key.dataset.version === camVariant);
        if (key.getAttribute('aria-pressed') !== on) key.setAttribute('aria-pressed', on);
      }
      const nombre = list.find(v => v.id === camVariant)?.label || '';
      const texto = currentKey.querySelector('span') || currentKey.appendChild(el('span'));
      if (texto.textContent !== nombre) texto.textContent = nombre;
      // (una estrella que no se puede poner no ocupa sitio)
      const estrella = home.querySelector('.ges-estrella') || favorites.querySelector('.ges-estrella');
      home.toggleAttribute('data-sin-estrella', !!estrella?.disabled);
      const teclas = 2 - Number(!!estrella?.disabled) + Number(!colorKey.hidden) + Number(!!favs);
      if (!deCanto) mideNaturales([...(dreamKey.hidden ? [] : [[dreamKey, 'dream']]), ...(fast ? [[optionsKey, 'opciones']] : []),
        ...(list.length > 1 ? [[currentKey, firma + nombre]] : []), ...(versions.children.length ? [[versions, firma]] : [])]);
      let dream = dreamKey.hidden ? 0 : deCanto ? 52 : anchoNatural(dreamKey, 'dream') + 8;
      let total = context.clientWidth - 52 - teclas * 52 - dream;
      const nombreNatural = () => anchoNatural(currentKey, firma + nombre);
      // las teclas propias: enteras junto a la versión (con su nombre o solo su icono), o detrás de «opciones»
      let abreviada = false, opciones = false;
      if (fast && !deCanto) {
        const con = list.length > 1 ? Math.min(...[nombreNatural(), versions.children.length ? anchoNatural(versions, firma) : Infinity]) + 8 : 0;
        if (con + fastAncho + 8 > total) {
          abreviada = list.length > 1 && 52 + fastAncho + 8 <= total;
          opciones = !abreviada;
        }
      }
      pon(optionsKey, !opciones);
      // (lo recién escaneado se queda a la vista aunque lo demás vaya en «opciones»: ahí llega volando)
      const mini = opciones && [...quick.querySelectorAll('.tex-mini-tecla')].some(key => {
        for (let n = key; n && n !== quick; n = n.parentElement) if (getComputedStyle(n).display === 'none') return false;
        return true;
      });
      home.toggleAttribute('data-mini', mini);
      if (mini) total -= 52;
      // (y si ni así cabe, DREAMCAM entra también en «opciones»)
      // (acostado, en los teléfonos más bajos, DREAMCAM se queda en Ajustes si no cabe en la columna)
      const enColumna = teclas + Number(list.length > 1) + Number(!!fast) + Number(dream > 0);
      const dreamDentro = dream > 0 && (deCanto ? enColumna * 52 - 8 > home.clientHeight
        : opciones && (list.length > 1 ? 52 : 0) + anchoNatural(optionsKey, 'opciones') + 8 > total);
      if (dreamDentro) { total += dream; dream = 0; }
      home.toggleAttribute('data-dream-dentro', dreamDentro);
      const libre = total - (opciones ? anchoNatural(optionsKey, 'opciones') + 8 : fast ? fastAncho + 8 : 0);
      let segmentos = false, ancho = 0;
      if (!deCanto && !abreviada && versions.children.length) {
        ancho = anchoNatural(versions, firma);
        segmentos = ancho + 8 <= libre;
      }
      pon(versions, !segmentos);
      pon(currentKey, segmentos || list.length < 2);
      if (segmentos) ancho += 8;
      else if (!currentKey.hidden && !deCanto) {
        abreviada = abreviada || nombreNatural() > libre - 8;   // (entero o solo su icono: nunca a medias)
        ancho = abreviada ? 44 : nombreNatural();
        if (currentKey.hasAttribute('data-abreviada') !== abreviada) currentKey.toggleAttribute('data-abreviada', abreviada);
        currentKey.style.setProperty('--version-ancho', ancho + 'px');
        ancho -= 44;   // (encajaReposo ya cuenta una tecla de 44)
      } else ancho = 0;
      const rotulo = !deCanto && !favs && !fast && libre - ancho - (segmentos || currentKey.hidden ? 0 : 52) >= 74;
      if (selector.hasAttribute('data-rotulo') !== rotulo) selector.toggleAttribute('data-rotulo', rotulo);
      home.toggleAttribute('data-opciones', opciones);
      return ancho + dream + (mini ? 52 : 0) + (opciones ? anchoNatural(optionsKey, 'opciones') + 8 : 0) - (estrella?.disabled ? 52 : 0);
    }
    optionsKey.addEventListener('click', () => setView('opciones'));
    versions.addEventListener('click', event => {
      const key = event.target.closest('[data-version]');
      if (key) pickCam(camFamily, key.dataset.version);
    });
    // DREAMCAM: la tecla de siempre (dream.js) decide si se ofrece; ésta la enciende y deja sus mandos abiertos.
    const dreamToggle = $('btnFilmDream');
    function paintDream() {
      const on = dreamToggle.getAttribute('aria-pressed') === 'true';
      pon(dreamKey, dreamToggle.hidden);
      if (dreamKey.disabled !== dreamToggle.disabled) dreamKey.disabled = dreamToggle.disabled;
      dreamKey.setAttribute('aria-pressed', String(on));
      dreamKey.setAttribute('aria-label', on ? 'DREAMCAM encendido · Abrir sus mandos' : 'DREAMCAM · Encender y abrir sus mandos');
    }
    if (dreamToggle) {
      new MutationObserver(paintDream).observe(dreamToggle, { attributes: true, attributeFilter: ['hidden', 'disabled', 'aria-pressed'] });
      paintDream();
      dreamKey.addEventListener('click', event => {
        event.stopPropagation();   // (tocar fuera de Parámetros los cierra)
        dreamToggle.click();
        if (window.flipDream?.active() && !body.classList.contains('cam-edit-open')) _toggleCamEdit(true);
      });
    }

    function encajaReposo() {
      if (home.hidden || !home.clientWidth) return;
      const rail = $('gesRiel'), tray = $('gesTira');
      if (!rail || !tray) return;
      const row = tray.querySelector('.ges-favs') || favorites.querySelector('.ges-favs');
      const multi = tray.querySelector('.ges-varios') || favorites.querySelector('.ges-varios');
      const n = row.children.length;
      const needed = n * 52 - 8;
      if (view === 'opciones') return;
      // (se cuentan por sus cajones, no por sus cajas: detrás de «opciones» van escondidas)
      let fast = quick.hidden ? 0 : quickItems().filter(key => {
        for (let n = key; n && n !== quick; n = n.parentElement) if (getComputedStyle(n).display === 'none') return false;
        return true;
      }).length;
      let allFast = fast ? fast * 52 - 8 : 0;
      // (el nombre del color de REACCIÓN va en su tecla: 18 px más ancha)
      if (fast && body.dataset.piel === 'objeto' && quick.querySelector('.reaccion-teclas:not([hidden]) [data-reaccion="paleta"]:not([hidden])')) allFast += 18;
      // («capturar» tampoco cabe en 44 px)
      if (fast && camFamily === 'CLON') allFast += 12;
      const anchoVersiones = repartoDirecto(fast, n, allFast);
      const fixed = 2 + Number(!colorKey.hidden) + Number(!currentKey.hidden);
      // (v173: con el teléfono acostado la fila de reposo va de canto, en la columna de la izquierda: el mismo
      //  reparto, de arriba abajo)
      const deCanto = camaraDeCanto();
      if (home.hasAttribute('data-opciones')) fast = allFast = 0;
      const budget = (deCanto ? home.clientHeight : home.clientWidth) - fixed * 52 - anchoVersiones;
      const rowHome = n > 0 && needed + (fast ? Math.min(allFast, 120) + 8 : 0) <= budget
        && (!fast || n >= 2);
      const favMore = n > 0 && !rowHome;
      const quickReserve = fast ? Math.min(allFast, 120) + 8 : 0;
      const favButton = favMore && budget >= 52 + quickReserve;
      if (favHome.hidden === favButton) favHome.hidden = !favButton;
      selector.toggleAttribute('data-fav-swipe', favMore && !favButton);
      if (favMore && !favButton) selector.title = 'Desliza hacia arriba para abrir Favoritos';
      else selector.removeAttribute('title');
      const extra = (rowHome ? needed + 8 : 0) + (favButton ? 52 : 0);
      const multiHome = !multi.hidden && budget - extra >= 52 + (fast ? Math.min(allFast, 120) + 8 : 0);
      const room = Math.max(0, budget - extra - (multiHome ? 52 : 0));
      const fastWidth = allFast <= room ? allFast : Math.max(44, Math.floor((room - 16) / 52) * 52 + 16);
      const star = tray.querySelector('.ges-estrella') || favorites.querySelector('.ges-estrella');
      if (star.parentElement !== tray) tray.append(star);
      const rowParent = rowHome ? tray : favorites;
      const multiParent = multiHome || multi.hidden ? tray : favorites;
      if (row.parentElement !== rowParent) rowParent.prepend(row);
      if (multi.parentElement !== multiParent) multiParent.append(multi);
      if (!rowHome) { row.style.removeProperty('width'); row.style.removeProperty('height'); }
      else if (deCanto) { row.style.removeProperty('width'); row.style.height = needed + 'px'; }
      else { row.style.removeProperty('height'); row.style.width = needed + 'px'; }
      quick.style.flexBasis = fastWidth + 'px';
      quick.toggleAttribute('data-fijas', fastWidth >= allFast);
      encajaRapidas();
    }

    function syncSection() {
      const name = params.querySelector('#csSections [aria-selected="true"]')?.textContent;
      if (name && sectionKey.textContent !== name) sectionKey.textContent = name;
      // (v166 bandeja: en la completa las secciones van a la vista en la fila de abajo; la tecla de sección,
      //  que se cambia por la lista al tocarla, es de la compacta, como en la v165)
      if (!compacta) sectionList = false;
      sectionKey.hidden = view !== 'parametros' || !compacta || sectionList;
      sectionKey.setAttribute('aria-expanded', String(sectionList));
      sectionKey.setAttribute('aria-label', 'Sección ' + (name || '') + ' · Cambiar sección');
      params.toggleAttribute('data-camera-sections', sectionList);
      // (al cambiar de sección, la tira de fichas vuelve a su primera ficha o a la elegida)
      const seccion = view === 'parametros' ? params.dataset.sec || '' : '';
      // (la cuadrícula de la sección anterior se va en el mismo instante, no en el cuadro siguiente)
      if (seccion !== ultimaSeccion) for (const pane of params.querySelectorAll('.cs-pane[data-rejilla]')) pane.removeAttribute('data-rejilla');
      if (view === 'parametros') pideBandeja(seccion !== ultimaSeccion);
      ultimaSeccion = seccion;
    }
    sectionKey.addEventListener('click', () => {
      sectionList = true;
      syncSection();
      pideBandeja(true);   // (la lista abre con la sección elegida a la vista)
      params.querySelector('#csSections [aria-selected="true"]')?.focus({ preventScroll: true });
    });
    // El movimiento vertical sobre una ficha conserva el gesto de elegir y girar
    // con el mismo dedo. La rueda y la ficha ahora comparten renglón.
    let contacto;
    params.addEventListener('pointerdown', event => {
      const chip = event.target.closest('.cs-chip:not([role="switch"])');
      // (v173: de canto las fichas bajan en columna: arrastrar en vertical recorre la columna, no pasa a la rueda)
      if (chip && event.isPrimary && event.button === 0 && !camaraDeCanto()) {
        contacto = { chip, id: event.pointerId, x: event.clientX, y: event.clientY };
      }
    });
    document.addEventListener('pointermove', event => {
      if (contacto?.id !== event.pointerId) return;
      const { chip, x, y } = contacto;
      const dx = Math.abs(event.clientX - x), dy = Math.abs(event.clientY - y);
      if (dx >= 6 && dx >= dy) { contacto = null; return; }
      if (dy < 8 || !params.contains(chip)) return;
      contacto = null;
      const wheel = chip.parameter?.bank?.wheel || chip.closest('.cs-bank')?.querySelector('.cs-wheel');
      if (!wheel) return;
      const init = { bubbles: true, cancelable: true, pointerId: event.pointerId,
        pointerType: event.pointerType, isPrimary: event.isPrimary, button: 0,
        buttons: event.buttons, clientX: event.clientX, clientY: event.clientY };
      chip.dispatchEvent(new PointerEvent('pointercancel', init));
      chip.click();
      wheel.dispatchEvent(new PointerEvent('pointerdown', init));
    }, true);
    for (const type of ['pointercancel', 'pointerup']) document.addEventListener(type, event => {
      if (contacto?.id === event.pointerId) contacto = null;
    }, true);
    params.addEventListener('click', event => {
      if (!sectionList || !event.target.closest('#csSections [data-sec]')) return;
      sectionList = false;
      syncSection();
      sectionKey.focus({ preventScroll: true });
    });
    new MutationObserver(syncSection).observe(params, { attributes: true, attributeFilter: ['data-sec'] });

    colorKey.addEventListener('click', () => setView('color'));
    function showFavorites() {
      if (dialog.open) close(false);
      favoritesFrom = view;
      setView('favoritos');
    }
    favKey.addEventListener('click', showFavorites);
    favHome.addEventListener('click', showFavorites);
    flipShell.cameraColor = {
      mount(node) { if (node.parentElement !== color) color.append(node); },
      paint(on, sample) {
        if (colorKey.hidden === on) colorKey.hidden = !on;
        if (sample) colorKey.firstElementChild.style.background = sample;
        if (!on && view === 'color') setView('reposo');
        else if (view === 'color') pideBandeja();
      },
    };

    function setView(next) {
      const cambia = next !== view;
      if (next !== view) {
        view = next;
        selector.innerHTML = view === 'reposo' ? icon('cam') + '<span>cámaras</span>' + icon('chev', 'class="cam-chevron"') : icon('back');
      }
      context.dataset.vista = view;
      if (view === 'parametros') {
        const bar = $('csSections');
        if (bar && !bar.hasAttribute('data-cam-tira')) bar.__encaja = cameraStrip(bar);
      }
      home.hidden = view !== 'reposo' && view !== 'opciones';
      picker.hidden = view !== 'camaras';
      color.hidden = view !== 'color';
      favorites.hidden = view !== 'favoritos';
      if (view === 'favoritos') {
        const tray = $('gesTira');
        const row = tray?.querySelector('.ges-favs');
        const multi = tray?.querySelector('.ges-varios'), star = tray?.querySelector('.ges-estrella');
        if (row) favorites.prepend(row);
        if (multi) favorites.append(multi);
        if (star) favorites.append(star);
        encajaFavoritos();
        // (abre con el favorito puesto a la vista)
        const favs = favorites.querySelector('.ges-favs');
        if (cambia && favs) { favs.scrollLeft = 0; aLaVistaEn(favs, favs.querySelector('.ges-fav.is-on')); }
      }
      if (view !== 'camaras' && selector.parentElement !== context) {
        context.prepend(selector);
        selector.classList.remove('deck-group', 'is-on');
        selector.removeAttribute('data-group');
        selector.removeAttribute('role');
        selector.removeAttribute('aria-selected');
        selector.removeAttribute('data-nav-open');
        for (const [tab, group] of tabGroup) {
          tab.hidden = false;
          tab.setAttribute('role', 'tab');
          tab.dataset.group = group;
          tab.dataset.navOpen = group;
          tab.setAttribute('aria-selected', String(group === browsing));
        }
      }
      const adjusting = view === 'parametros';
      if (adjusting && closeParams.parentElement !== context) selector.before(closeParams);
      else if (!adjusting && closeParams.parentElement === context) top.prepend(closeParams);
      if (!adjusting) sectionList = false;
      syncSection();
      selector.hidden = adjusting;
      selector.toggleAttribute('data-nav-back', dialog.open);
      deckAdjust.setAttribute('aria-pressed', String(view === 'parametros'));
      selector.setAttribute('aria-expanded', String(view !== 'reposo'));
      selector.setAttribute('aria-label', view === 'reposo' ? 'Cámaras · ' + cameraName(current) : 'Volver');
      if (view === 'camaras') { syncFamily(browsing); paintStrip(); encajaCamaras.pide(); }
      else {
        if (currentKey.parentElement !== rail) rail.append(currentKey);
      }
      // (al volver al reposo la bandeja se cierra en el acto y sin medir —una fila, nada tapa—, antes de encajar el
      //  reposo: elegir cámara cuesta una sola pasada de estilos y de caja; la medida de antes de pintar lo confirma)
      if (cambia && view === 'reposo') cierraBandeja();
      if (view === 'reposo') pideReposo();
      // (al abrir una vista la bandeja toma sus filas en el acto —lo que se mida o se toque justo después ya la
      //  encuentra en su sitio— y se vuelve a medir antes de pintar, cuando el resto de la vista se acomodó)
      if (cambia && view !== 'reposo') mideBandeja();
      pideBandeja(cambia);
    }
    const deckAdjust = $('deckAdjust');
    let favorGesture, preventSelectorClick = false;
    selector.addEventListener('pointerdown', event => {
      preventSelectorClick = false;
      if (view === 'reposo' && selector.hasAttribute('data-fav-swipe') && event.isPrimary && event.button === 0) {
        favorGesture = { x: event.clientX, y: event.clientY };
        selector.setPointerCapture(event.pointerId);
      }
    });
    selector.addEventListener('pointercancel', () => { favorGesture = null; });
    selector.addEventListener('pointerup', event => {
      if (!favorGesture) return;
      const { x, y } = favorGesture;
      favorGesture = null;
      const dy = y - event.clientY;
      if (dy < 26 || Math.abs(event.clientX - x) > dy) return;
      preventSelectorClick = true;
      showFavorites();
    });
    selector.addEventListener('keydown', event => {
      if (event.key === 'ArrowUp' && view === 'reposo' && selector.hasAttribute('data-fav-swipe')) {
        event.preventDefault();
        showFavorites();
      }
    });
    selector.addEventListener('click', event => {
      if (preventSelectorClick) {
        preventSelectorClick = false;
        return;
      }
      if (view === 'camaras') event.stopPropagation();
      if (dialog.open) return close();
      if (view === 'reposo') {
        showFamily(groupOf(camFamily));
        recuerda();
      } else setView(view === 'favoritos' ? favoritesFrom : 'reposo');
    });

    // Tocar fuera —la imagen o el fondo— cierra lo que esté abierto abajo. Deslizar no: ese cambia de look. En
    // Parámetros se queda, porque ahí se mira la imagen mientras se mueve la rueda.
    let fuera = null;
    addEventListener('pointerdown', event => {
      fuera = event.isPrimary && !event.button && ['camaras', 'color', 'opciones', 'favoritos'].includes(view) && !dialog.open
        && body.dataset.tab === 'cam' && event.target instanceof Element
        && (event.target === document.documentElement || !event.target.closest('#camDeck, button, a, input, select, textarea, label, dialog, [role="button"], [role="dialog"]'))
        ? { x: event.clientX, y: event.clientY, t: event.timeStamp, view } : null;
    }, true);
    addEventListener('pointercancel', () => { fuera = null; }, true);
    addEventListener('pointerup', event => {
      const f = fuera;
      fuera = null;
      if (f && f.view === view && event.isPrimary && event.timeStamp - f.t < 500 && Math.hypot(event.clientX - f.x, event.clientY - f.y) < 10) setView('reposo');
    }, true);

    // Las teclas nativas de cada variante siguen siendo las mismas. Las
    // añaden sus módulos, a veces al cargar el motor diferido.
    function attachQuick() {
      const head = deck.querySelector(':scope > .si-banda-cabeza');
      if (head) quick.append(head);
      for (const row of deck.querySelectorAll('.reaccion-teclas')) if (!quick.contains(row)) quick.append(row);
      actualizaAtajos();
    }
    function actualizaAtajos() {
      const fila = body.dataset.piel === 'objeto' ? '.reaccion-teclas' : '.si-rapidas';
      const on = !!quick.querySelector(fila + ':not([hidden])');
      if (quick.hidden === on) quick.hidden = !on;
      home.toggleAttribute('data-atajos', on);
      pideReposo();
    }
    const quickMount = new MutationObserver(attachQuick);
    quickMount.observe(deck, { childList: true });
    quickMount.observe(stripItems, { childList: true });
    new MutationObserver(records => {
      if (records.some(r => [...r.addedNodes].some(node => node.nodeType === 1
          && (node.matches('.reaccion-teclas') || node.querySelector('.reaccion-teclas'))))) attachQuick();
    }).observe(panel, { childList: true, subtree: true });
    new MutationObserver(actualizaAtajos).observe(quick, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });

    function tile(camera, inline = false) {
      const { family, variant, label, photo } = camera;
      const key = el('button', { class: inline ? 'nav-option' : 'nav-strip-tile', type: 'button',
        'aria-label': label, title: label, 'data-feel': 'slide' });
      if (inline) {
        key.dataset.navFamily = family;
        if (variant) key.dataset.navVariant = variant;
      } else {
        key.dataset.stripFamily = family;
        if (variant) key.dataset.stripVariant = variant;
      }
      if (photo) {
        const thumb = el('i', { 'aria-hidden': 'true' });
        thumb.style.backgroundImage = photo;
        const live = livePhotos.get(cameraId(camera));
        if (live && !inline) thumb.append(live);
        key.append(thumb);
      }
      const text = el('span');
      text.textContent = label;
      key.append(text);   // (v166 bandeja: la ficha grande lleva su nombre entero bajo la foto)
      key.addEventListener('click', () => {
        if (dialog.open) close(false);
        setView('reposo');
        pickCam(family, variant);
        selector.focus({ preventScroll: true });
      });
      return key;
    }

    function syncFamily(group) {
      browsing = group;
      const label = labels.get(group);
      familyKey.dataset.family = group;
      allKey.setAttribute('aria-label', 'Ver todas las cámaras de ' + label);
      // (v166 bandeja: los tres segmentos se quedan a la vista; «volver» es la tecla de Cámaras,
      //  que ya no se muda al sitio del segmento activo)
      for (const [tab, id] of tabGroup) {
        const on = id === group;
        tab.classList.toggle('is-on', on);
        tab.setAttribute('aria-selected', String(on));
        tab.hidden = false;
        tab.setAttribute('role', 'tab');
        tab.dataset.group = id;
        tab.dataset.navOpen = id;
      }
      if (view === 'camaras') selector.setAttribute('aria-label', 'Volver · ' + label);
    }

    function showFamily(group) {
      setView('camaras');
      syncFamily(group);
      arrangeFamilies([group]);
      stripItems.scrollLeft = 0;
      stripItems.scrollTop = 0;
      encajaCamaras();
      if (group === groupOf(camFamily)) aLaVistaEn(stripItems, activeTile());
      pideBandeja(true);
    }
    function arrangeFamilies(order) {
      // (v181: cada cajón enseña solo lo suyo y siempre en el mismo orden: la mano aprende dónde está cada cámara)
      const [group] = order, cerca = group === groupOf(camFamily) ? [...extras] : [];
      groups.replaceChildren(...familyRows.get(group), ...(previous && group === groupOf(previous.family) ? [previousKey] : []), ...cerca, favKey);
      // (las teclas de los motores nunca salen de la página: sus módulos las buscan por su id aunque no se vean)
      if (!cerca.length) guarda.append(...extras);
    }

    function activeTile() {
      const keys = familyRows.get(groupOf(camFamily)) || [];
      const candidates = keys.filter(k => k.dataset.stripFamily === camFamily);
      return candidates.find(k => k.dataset.stripVariant === camVariant)
        || candidates.find(k => !k.dataset.stripVariant);
    }

    function paintStrip() {
      const entera = view === 'camaras' || (stripCatalog && stripCatalog !== 'inicio');
      // (v167: la firma de la tira entera lleva los looks de CLON a la mano —cambian al aprender uno, al borrarlo
      //  o al ponerle estrella—: la tira se vuelve a armar y enseña siempre lo que recorre el deslizamiento)
      const firma = entera ? 'completo|' + variantsOf('CLON').map(v => v.id + ' ' + v.label).join('|') : 'inicio';
      reconoceExtras();
      if (stripCatalog !== firma) {
        stripCatalog = firma;
        const clonThumbs = entera ? new Map((window.flipClon?.looks() || []).map(look => [look.id, look.thumb])) : null;
        for (const [group] of GROUPS) {
          const cards = catalog.filter(c => c.group === group);
          const base = cards.map(card => {
            if (!fichasBase.has(card)) fichasBase.set(card, tile(card));
            return fichasBase.get(card);
          });
          if (entera) {
            // (sin looks guardados no hay nada que sumar: la ficha de CLON ya es «crear uno»)
            for (const look of looksDe(group).filter(l => l.family === 'CLON' && esLook(l))) {
              const thumb = look.family === 'CLON' ? clonThumbs.get(look.variant) : '';
              let photo = look.photo;
              if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(thumb)) photo = `url('${thumb}')`;
              else photo = variantPhoto(look.family, look.variant) || photo;
              base.push(tile({ ...look, photo }));
            }
          }
          familyRows.set(group, base);
        }
        arrangeFamilies([browsing]);
        stripItems.setAttribute('aria-label', 'Cámaras de película, digitales y custom');
        encajaCamaras.pide();
      }
      if (!dialog.open) for (const row of extras) {
        if (row.parentElement !== groups && browsing === groupOf(camFamily)) favKey.before(row);
      }
      const active = activeTile();
      for (const key of groups.querySelectorAll('[data-strip-family]')) {
        const on = String(key === active);
        if (key.getAttribute('aria-pressed') !== on) key.setAttribute('aria-pressed', on);
      }
    }
    // Actualiza la cámara puesta mientras se ve su ficha. Las demás conservan
    // la última muestra de cuando estaban puestas.
    let ultimaMiniatura = -Infinity;
    flipShell.actualizaMiniatura = now => {
      if (picker.hidden || context.hidden || now - ultimaMiniatura < 100) return;
      ultimaMiniatura = now;
      recuerda();
    };
    function recuerda() {
      if (!current || !display.width || !display.height || !vid.videoWidth) return;
      const id = cameraId(current);
      const canvas = livePhotos.get(id) || el('canvas', { 'aria-hidden': 'true' });
      const scale = 96 / Math.max(display.width, display.height);
      const width = Math.max(1, Math.round(display.width * scale));
      const height = Math.max(1, Math.round(display.height * scale));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      canvas.getContext('2d').drawImage(display, 0, 0, canvas.width, canvas.height);
      livePhotos.set(id, canvas);
      const thumb = activeTile()?.querySelector('i');
      if (thumb && canvas.parentElement !== thumb) thumb.append(canvas);
    }
    // Deslizar el visor (y ← → en el teclado) recorre lo que la banda enseña: con Favoritos abierto, los
    // favoritos (favoritos.js); si no, los looks del cajón de la cámara puesta, con vuelta y sin salir de él.
    // Pasa por el mismo camino que tocar su ficha (pickCam, con la carga del motor a demanda). pickCam deja la
    // cámara puesta al instante aunque su motor siga cargando: el siguiente se cuenta desde ese destino, y los
    // deslizamientos seguidos no se atoran ni se saltan ninguno. Devuelve el rótulo de la ficha ('' si no pasó).
    function pasoGrupo(dir) {
      if (typeof camFamily === 'undefined' || body.dataset.look || body.classList.contains('portal-mode')) return '';
      const ring = looksDe(groupOf(camFamily)).filter(esLook);
      if (!ring.length) return '';
      const at = ring.findIndex(look => look.family === camFamily && look.variant === camVariant);
      const next = ring[((at < 0 ? (dir > 0 ? -1 : 0) : at) + dir + ring.length) % ring.length];
      if (next.family === camFamily && next.variant === camVariant) return '';
      pickCam(next.family, next.variant);
      return next.label;
    }
    flipShell.pasoGrupo = pasoGrupo;
    flipShell.todasALaVista = () => { todas = true; };   // (el recorrido la recoge en tira; al terminar vuelve)
    // Sin permiso de cámara, su aviso y su botón mandan: lo que esté abierto abajo se recoge.
    const puerta = $('cameraGate');
    new MutationObserver(() => { if (!puerta.hidden && ['camaras', 'color', 'opciones'].includes(view)) setView('reposo'); })
      .observe(puerta, { attributes: true, attributeFilter: ['hidden'] });
    flipShell.pasoLook = dir => view === 'favoritos' && window.flipFavoritos?.visibles().length
      ? flipFavoritos.paso(dir) : pasoGrupo(dir);
    params.addEventListener('click', event => {
      // Una muestra puede volver a pintar su lista en el mismo clic. El
      // cierre al tocar fuera no debe ver el nodo que acaba de salir del DOM.
      if (!params.contains(event.target) && event.target.closest('.pal-swatch, .pcs-slot')) {
        event.stopPropagation();
        return;
      }
      const chip = event.target.closest('.cs-chip');
      if (chip && chip.getAttribute('role') !== 'switch') chip.closest('.cs-pane').scrollLeft = 0;
    });
    // (v166 bandeja: la rueda sale de la tira a su propia fila; la tira de arriba lleva fichas de 88 px o
    //  más, tres enteras y el asomo de la cuarta. Las teclas de texto miden lo que las fichas; muestras,
    //  pegatinas y ranuras conservan su ancho propio)
    const itemsDeTira = pane => [...pane.querySelectorAll('button, .pal-swatch, .pcs-slot, input:not([type="hidden"])')]
      .filter(key => !key.closest('[hidden], .cs-slot'));
    const tramoParametros = key => key.matches('.cs-key, .cs-chip, .cs-segment, .cs-keys button:not(.cam-stk-btn, .cam-stk-del)') ? 1 : 0;
    for (const pane of params.querySelectorAll(':scope > [id$="EditPanel"], :scope > #camMobileUtilityDock, :scope > #palColorTabs, :scope > #camStickerPanel')) {
      cameraStrip(pane, { ficha: 88, items: () => itemsDeTira(pane), tramo: tramoParametros, minimo: () => 3, piso: 88,
        piezas: '.cam-stk-btn, .cam-stk-del' });
    }
    function paneVisible() {
      return [...params.querySelectorAll(':scope > .cs-pane')].find(pane => pane.getClientRects().length);
    }
    // Las ruedas de un panel (las de sus bancos, estén dentro de él o, sin «mask-clip: no-clip», fuera).
    const ruedasDe = pane => [...params.querySelectorAll('.cs-wheel')].filter(w => pane.contains(w) || (w.bank && pane.contains(w.bank.root)));
    // La tira de Parámetros lleva su degradado en las orillas (mask) y la rueda, hija del panel, va en su fila de
    // abajo, fuera de la caja de la tira: «mask-clip: no-clip» deja la rueda sin enmascarar. Donde no se admite (lo
    // dice CSS.supports), la rueda sale del panel mientras la bandeja de Parámetros está abierta —a #palettes, junto a
    // su panel— y vuelve a su banco al cerrarla: la tira lleva su degradado igual y la rueda no se borra.
    const ruedaAparte = !(window.CSS && CSS.supports('mask-clip', 'no-clip'));
    body.toggleAttribute('data-rueda-aparte', ruedaAparte);
    function colocaRuedas(visible) {
      if (!ruedaAparte) return;
      for (const w of [...document.querySelectorAll('#palettes .cs-wheel')]) {
        if (!w.bank) continue;
        if (view === 'parametros') {
          const pane = w.bank.root.closest('.cs-pane');
          if (w.parentElement !== params && pane) pane.after(w);
          w.toggleAttribute('data-otra', pane !== visible);
        } else if (w.parentElement !== w.bank.root) {
          w.removeAttribute('data-otra');
          w.bank.root.append(w);
        }
      }
    }
    // Las pestañas de sección (v166 · la bandeja): una tira como las demás. Si no caben todas: k enteras y 16 px de
    // la siguiente, con su degradado, al principio; y lo mismo del otro lado al final (las k primeras y las k últimas
    // suman lo mismo: se ensanchan para cuadrar, nunca por debajo de su rótulo ni de 44 px). La tira para solo al
    // principio y al final, así que toda sección queda a un deslizamiento y un toque, y la elegida abre a la vista.
    function encajaSecciones(abre) {
      const bar = $('csSections');
      if (!bar || view !== 'parametros' || !bar.clientWidth) return;
      const tabs = [...bar.querySelectorAll('.cs-key')].filter(t => t.getClientRects().length);
      bar.removeAttribute('data-ajustada');
      bar.setAttribute('data-midiendo', '');
      const n = tabs.map(t => Math.max(44, t.getBoundingClientRect().width));
      bar.removeAttribute('data-midiendo');
      const C = bar.clientWidth, g = 8, m = tabs.length;
      let plan = null;
      const suma = lista => lista.reduce((a, b) => a + b, 0);
      if (suma(n) + (m - 1) * g > C + .5) {
        // Dos paradas: al principio, las k primeras enteras y 16 px (12–20) de la siguiente; al final, la última al
        // ras, las que van de j + 1 en adelante enteras y 16 px de la j. Entre las dos se ven todas (j < k). Cada
        // pestaña se ensancha lo mismo mientras sirva a las dos paradas; lo que falte a una, en las que solo se ven en
        // ella. Enteras en cada parada: seis de siete en INTERFAZ desde 380 px, cinco en lo demás; de los repartos que
        // cumplen, el que menos ensancha una pestaña.
        const meta = cuantas => C - 16 - cuantas * g;
        const reparte = minimo => {
          const planes = [];
          for (let k = m - 1; k >= Math.max(minimo, Math.ceil(m / 2)); k--) {
            const Ss = suma(n.slice(0, k));
            if (Ss > meta(k) + 4) continue;
            for (let j = 0; j < k && m - 1 - j >= minimo; j++) {
              const fin = m - 1 - j, Se = suma(n.slice(j + 1));
              if (Se > meta(fin) + 4) continue;
              const xs = Math.max(0, (meta(k) - Ss) / k), xe = Math.max(0, (meta(fin) - Se) / fin), e = Math.min(xs, xe);
              const w = n.map(x => x + e);
              for (let i = 0; i <= j; i++) w[i] += k * (xs - e) / (j + 1);
              for (let i = k; i < m; i++) w[i] += fin * (xe - e) / (m - k);
              planes.push({ k, j, w, estira: Math.max(...w.map((x, i) => x / n[i])) });
              break;
            }
          }
          return planes.sort((a, b) => a.estira - b.estira || b.k - a.k)[0] || null;
        };
        plan = reparte(Math.min(m - 1, body.dataset.piel === 'interfaz' && innerWidth >= 380 ? 6 : 5)) || reparte(Math.ceil(m / 2));
      }
      tabs.forEach((t, i) => {
        const valor = plan ? plan.w[i].toFixed(2) + 'px' : '';
        if (t.style.getPropertyValue('--tab-ancho') !== valor) valor ? t.style.setProperty('--tab-ancho', valor) : t.style.removeProperty('--tab-ancho');
      });
      bar.toggleAttribute('data-ajustada', !!plan);
      if (abre || bar.__elegida !== params.dataset.sec) {
        bar.__elegida = params.dataset.sec;
        const sel = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
        bar.scrollLeft = plan && sel >= plan.k ? bar.scrollWidth : 0;
      }
      bar.__encaja?.();
    }
    // Filas de la bandeja y lo que tapa de la imagen. Se mide al abrir, al cambiar de sección, cuando
    // algo de la sección aparece o se va y cuando cambia la caja de la imagen; nunca al pintar un cuadro.
    //   · Cámaras, Favoritos, Variantes / catálogo: [fichas grandes] y [‹ …].
    //   · Parámetros, completa: [fichas] [rueda] [‹ secciones] (las filas que tenga la sección).
    //   · Parámetros, compacta (si la completa —tres filas, 160 px— taparía más de 12 px de la imagen: 9:16,
    //     pantallas bajas): [sección · fichas] y [‹ rueda]; sin rueda, una fila [‹ sección fichas], la de la v165.
    //     Se decide con la caja de la imagen y el pie de la banda, que la bandeja no mueve: no oscila.
    const COMPLETA = 44 + 56 + 44 + 2 * 8;
    let bandejaPendiente = 0, bandejaAbre = false, compacta = false, filasCompacta = [44];
    function pideBandeja(abre = false) {
      bandejaAbre = bandejaAbre || abre;
      if (!bandejaPendiente) bandejaPendiente = requestAnimationFrame(() => { bandejaPendiente = 0; mideBandeja(); });
    }
    // El reposo, escrito sin leer la página: lo mismo que mideBandeja deja al medirlo (una fila de 44, nada abierto).
    function cierraBandeja() {
      context.style.setProperty('--bandeja-filas', '44px');
      context.style.setProperty('--bandeja-alto', '44px');
      context.dataset.filas = '1';
      body.classList.remove('bandeja-abierta');
      context.dataset.tapa = 'no';
    }
    function mideBandeja() {
      const abre = bandejaAbre;
      bandejaAbre = false;
      const img = display.getBoundingClientRect(), fondo = context.getBoundingClientRect().bottom;
      // (v173: acostado, la bandeja se abre en la columna de la izquierda, que se ensancha y corre la imagen: nunca la
      //  tapa, y Parámetros va siempre completa —la columna tiene alto de sobra para sus secciones—)
      const deCanto = camaraDeCanto();
      const tapaCon = alto => !deCanto && !context.hidden && img.height ? Math.max(0, Math.round(img.bottom - (fondo - alto - 8))) : 0;
      // (v181: Parámetros va siempre completa —secciones, mandos y rueda a la vista—; mientras se gira la rueda sobre
      //  la imagen, lo demás se desvanece: directo.css)
      const compactaAhora = false;
      if (compactaAhora !== compacta) {
        compacta = compactaAhora;
        context.toggleAttribute('data-compacta', compacta);
        syncSection();
      }
      const filas = [];
      let pane;
      const rejilla = !deCanto && !context.hidden && (view === 'catalogo' || (view === 'camaras' && todas));
      context.toggleAttribute('data-rejilla', rejilla);
      // (de canto, «todas» abre la cuadrícula al lado de la columna, encima de la imagen, y se va al elegir o cerrar)
      context.toggleAttribute('data-rejilla-canto', deCanto && !context.hidden && view === 'camaras' && todas);
      const columnas = innerWidth >= 700 ? 6 : 3;
      context.style.setProperty('--rejilla-columnas', columnas);
      allKey.setAttribute('aria-expanded', String(view === 'camaras' && todas));
      if (!context.hidden && ['camaras', 'favoritos', 'catalogo'].includes(view)) {
        const ficha = parseFloat(getComputedStyle(context).getPropertyValue('--bandeja-ficha')) || 86;
        if (rejilla) {
          // (las teclas sin foto —Favoritos y las de escucha— van juntas en un renglón de 44 al pie)
          const todasFichas = fichas(view === 'catalogo' ? content : stripItems).filter(key => key.getClientRects().length);
          const lista = todasFichas.filter(key => key.matches('.nav-strip-tile, .nav-option')).length;
          // (Favoritos sola aprovecha el hueco del último renglón, si lo hay; las de escucha empiezan el suyo)
          const teclas = todasFichas.filter(key => !key.matches('.nav-strip-tile, .nav-option'));
          const cabe = lista % columnas && !teclas.some(key => key.id === 'escuchaOn') ? columnas - lista % columnas : 0;
          const pie = Math.ceil(Math.max(0, teclas.length - cabe) / columnas) * 52;
          const techo = fondo - 52 - Math.max(56, top.getBoundingClientRect().bottom + 8) - 8;
          // (si falta alto para que entren todas, la ficha cede hasta 70 px —68 en los teléfonos angostos—)
          const renglones = Math.ceil(lista / columnas), falta = renglones * (ficha + 8) - 8 + pie - techo;
          const corta = ficha - Math.ceil(falta / renglones);
          const justa = falta > 0 && corta >= (ficha > 70 ? 70 : 68) ? corta : ficha;
          context.style.setProperty('--rejilla-ficha', justa + 'px');
          filas.push(Math.max(ficha, Math.min(techo, renglones * (justa + 8) - 8 + pie)), 44);
        } else filas.push(ficha, 44);
      } else if (!deCanto && !context.hidden && view === 'color') {
        const n = fichas(color).filter(key => key.getClientRects().length).length + color.querySelectorAll('.ges-campo:not([hidden])').length;
        const porFila = innerWidth >= 380 ? 7 : 6, muestras = Math.max(1, Math.ceil((n + 1) / porFila));
        context.style.setProperty('--color-columnas', porFila);
        filas.push(...Array(muestras).fill(44));
      } else if (!context.hidden && view === 'parametros') {
        // (la cuadrícula se pone al final y solo a la sección puesta: si se quedara en la anterior, seguiría a la vista)
        for (const otro of params.querySelectorAll('.cs-pane[data-rejilla]')) otro.removeAttribute('data-rejilla');
        pane = paneVisible();
        const arriba = !!pane && itemsDeTira(pane).some(key => key.getClientRects().length);
        colocaRuedas(pane);
        const rueda = !!pane && ruedasDe(pane).some(w => !w.hidden && !w.hasAttribute('data-otra') && w.getClientRects().length);
        if (compacta) {
          // (con la lista de secciones abierta la tira se esconde: el alto se queda como estaba)
          if (!sectionList) filasCompacta = rueda ? [44, 56] : [44];
          filas.push(...filasCompacta);
        } else {
          // (v181: los mandos en cuadrícula, todos a la vista: hasta cinco por fila)
          const mandos = pane ? itemsDeTira(pane).filter(key => key.getClientRects().length) : [];
          const enRejilla = !deCanto && mandos.length > 0 && mandos.every(key => tramoParametros(key) === 1);
          const porFila = innerWidth >= 380 ? 5 : 4, renglones = enRejilla ? Math.ceil(mandos.length / porFila) : 1;
          for (const otro of params.querySelectorAll('[data-rejilla]')) if (otro !== pane || !enRejilla) otro.removeAttribute('data-rejilla');
          if (enRejilla) { pane.setAttribute('data-rejilla', ''); pane.style.setProperty('--columnas', Math.ceil(mandos.length / renglones)); }
          if (arriba) filas.push(44 * renglones + 8 * (renglones - 1));
          if (rueda) filas.push(56);
          filas.push(44);
        }
        // (de canto, la rueda va al pie de la columna de fichas: si la sección no lleva, las fichas llegan al pie)
        if (deCanto) context.dataset.rueda = rueda ? 'si' : 'no';
      } else filas.push(44);
      const alto = filas.reduce((total, h) => total + h, 0) + 8 * (filas.length - 1);
      const abierta = filas.length > 1;
      context.style.setProperty('--bandeja-filas', filas.map(h => h + 'px').join(' '));
      context.style.setProperty('--bandeja-alto', alto + 'px');
      context.dataset.filas = String(filas.length);
      body.classList.toggle('bandeja-abierta', abierta);
      if (view === 'parametros') encajaSecciones(abre);
      else colocaRuedas(null);
      // Al abrir (o cambiar de sección) la tira empieza en su primera ficha o en la elegida.
      if (abre && pane && !sectionList) {
        pane.scrollLeft = 0;
        if (deCanto) pane.scrollTop = 0;
        const chip = pane.querySelector('.cs-chip[aria-pressed="true"]');
        if (chip && chip.getClientRects().length) {
          const a = chip.getBoundingClientRect(), b = pane.getBoundingClientRect();
          if (a.right > b.right - 16) pane.scrollLeft += a.left - b.left;
          if (deCanto && a.bottom > b.bottom - 16) pane.scrollTop += a.top - b.top;
        }
      }
      // Lo que tapa de la imagen (con el suelo, que empieza 8 px por encima de la bandeja).
      const tapa = abierta ? tapaCon(alto) : 0;
      context.dataset.tapa = tapa ? 'si' : 'no';
      flipShell.bandejaMedida = { vista: view, filas: filas.length, alto, tapa, compacta,
        imagen: [Math.round(img.top), Math.round(img.bottom)], bandeja: Math.round(fondo - alto) };
    }
    addEventListener('resize', () => pideBandeja());
    new ResizeObserver(() => pideBandeja()).observe(display);   // (otro formato: otra caja de imagen)
    // (la rueda reescribe estilos en cada muesca: solo cuentan lo que se esconde y el panel que se ve)
    const panelVisto = new WeakMap();
    const cambiaPanel = pane => { const d = pane.style.display; if (panelVisto.get(pane) === d) return false; panelVisto.set(pane, d); return true; };
    new MutationObserver(records => {
      // (de un panel solo cuenta que se muestre o se esconda: su degradado también va en su estilo y cambia al deslizar)
      if (view === 'parametros' && records.some(r => r.attributeName === 'hidden' || (r.target.matches?.('.cs-pane') && cambiaPanel(r.target)))) pideBandeja();
    }).observe(params, { subtree: true, attributes: true, attributeFilter: ['hidden', 'style'] });
    function paintNav() {
      const inCamera = flipShell.module() === 'cam' && !body.dataset.look;
      const changedLayout = inCamera !== deck.classList.contains('nav-camera');
      deck.classList.toggle('nav-camera', inCamera);
      body.classList.toggle('camara-un-nivel', inCamera);
      context.hidden = !inCamera;
      if (!inCamera) {
        if (dialog.open) close(false);
        if (params.parentElement === context) paramAnchor.after(params);
        if (current) setView('reposo');
        if (changedLayout) measureSoon();
        return;
      }
      if (params.parentElement !== context) context.append(params);
      actualizaAtajos();
      const active = { family: camFamily, variant: camVariant };
      if (!current || cameraId(current) !== cameraId(active) || current.variant !== active.variant) {
        if (current && cameraId(current) !== cameraId(active)) previous = current;
        if (view !== 'camaras') syncFamily(groupOf(camFamily));
      }
      current = active;
      pideReposo();
      currentKey.setAttribute('aria-label', 'Versión ' + (variantName(camFamily, camVariant) || '') + ' de ' + cameraName(active) + ' · Cambiar');
      allKey.setAttribute('aria-label', 'Ver todas las cámaras de ' + labels.get(browsing));
      previousKey.hidden = !previous;
      if (previous) {
        previousKey.setAttribute('aria-label', 'La anterior · ' + cameraName(previous));
        const photo = catalog.find(c => cameraId(c) === cameraId(previous))?.photo;
        if (photo) previousKey.querySelector('i').style.backgroundImage = photo;
      }
      const adjusting = body.classList.contains('cam-edit-open');
      if (adjusting && dialog.open) close(false);
      setView(adjusting ? 'parametros' : view === 'parametros' ? 'reposo' : view);
      paintStrip();
      if (changedLayout) measureSoon();
    }

    function open(label, trigger, keys) {
      from = view;
      opener = trigger;
      opener.setAttribute('aria-expanded', 'true');
      title.textContent = label;
      dialog.setAttribute('aria-label', label);
      reconoceExtras();
      content.replaceChildren(...keys);
      extrasRow.replaceChildren(...extras);
      extrasRow.hidden = !extras.size;
      dialog.show();
      setView('catalogo');
      // (abre con la ficha puesta a la vista: la primera, o la puesta si quedaría fuera)
      content.scrollLeft = 0;
      extrasRow.scrollLeft = 0;
      encajaFicha();
      encajaExtras();
      aLaVistaEn(content, content.querySelector('[aria-current="true"], .nav-last'));
      content.focus({ preventScroll: true });
    }
    function reconoceExtras() {
      // Estos mandos llegan de los motores. Se trasladan sus nodos para
      // conservar sus estados, selectores de tinta y manejadores.
      for (const row of panel.querySelectorAll('#siCajon > .si-cajon-fila:not(.si-cajon-variantes)')) extras.add(row);
    }
    function close(restore = true) {
      dialog.close();
      delete dialog.dataset.current;
      opener?.setAttribute('aria-expanded', 'false');
      setView(from);
      if (restore) selector.focus({ preventScroll: true });
    }
    // «todas» pasa de la cuadrícula a la tira y de vuelta: todas las cámaras del cajón a la vez, sin deslizar.
    function showCameras() {
      todas = !todas;
      setView('camaras');
      stripItems.scrollTop = stripItems.scrollLeft = 0;
      mideBandeja();
      encajaCamaras();
      aLaVistaEn(stripItems, activeTile());
    }
    // La foto de una variante en Variantes: su muestra propia (body/look-FAMILIA-VARIANTE.webp, una por variante
    // desde la v145) sobre la de su cámara, que se ve si la propia falta; en CLON, la miniatura del look.
    function fotoVariante(family, id) {
      if (family === 'CLON') {
        const thumb = (window.flipClon?.looks() || []).find(look => look.id === id)?.thumb || '';
        if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(thumb)) return `url('${thumb}')`;
      }
      return isFilm(family) ? lookPhoto(family, id) : lookPhoto(family, id) + ', ' + lookPhoto(family);
    }
    currentKey.addEventListener('click', () => {
      // (con solo dos versiones no hay nada que elegir en una hoja: la tecla pasa a la otra, en un toque)
      const dos = !isFilm(camFamily) && camFamily !== 'CLON' ? variantsOf(camFamily) : [];
      if (dos.length === 2) return pickCam(camFamily, dos.find(v => v.id !== camVariant).id);
      dialog.dataset.current = 'true';
      open('Variantes · ' + cameraName(current), currentKey,
        variantsOf(camFamily).map(v => {
          const key = tile({ family: camFamily, variant: v.id, label: v.label, photo: fotoVariante(camFamily, v.id) }, true);
          if (v.id === camVariant) key.setAttribute('aria-current', 'true');
          return key;
        }));
    });
    allKey.addEventListener('click', showCameras);
    previousKey.addEventListener('click', () => {
      if (!previous) return;
      if (dialog.open) close(false);
      setView('reposo');
      pickCam(previous.family, previous.variant);
      selector.focus({ preventScroll: true });
    });
    document.addEventListener('pointerdown', event => {
      if (dialog.open && !context.contains(event.target)) close(false);
    }, true);
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('close', () => { if (!dialog.open && view === 'catalogo') close(false); });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || view === 'reposo') return;
      if (view === 'parametros') {
        if (sectionList) {
          event.stopImmediatePropagation();
          sectionList = false;
          syncSection();
          sectionKey.focus({ preventScroll: true });
        }
        return;
      }
      if (dialog.open) close();
      else setView('reposo');
    });
    familyKey.addEventListener('click', event => {
      const key = event.target.closest('[data-group]');
      if (!key || context.hidden) return;
      if (!dialog.open) showFamily(key.dataset.group);
    });
    familyKey.addEventListener('keydown', event => {
      const keys = [...familyKey.querySelectorAll('[data-group]')], index = keys.indexOf(event.target);
      if (index < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? keys.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : -1) + keys.length) % keys.length;
      keys[next].click();
      keys[next].focus();
    });

    // «Ver todas» conserva la entrada directa del recorrido. Si la guía
    // señala una ficha de la tira, se muestra esa misma tira en su banda.
    new MutationObserver(records => {
      if (records.some(r => r.target.getAttribute('aria-describedby') === 'recorridoFrase')) setView('camaras');
    }).observe(stripItems, { subtree: true, attributes: true, attributeFilter: ['aria-describedby'] });

    let inicio;
    currentKey.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      inicio = { x: event.clientX, y: event.clientY };
      if (event.pointerType === 'mouse') currentKey.setPointerCapture(event.pointerId);
    });
    currentKey.addEventListener('pointercancel', () => { inicio = undefined; });
    currentKey.addEventListener('pointerup', event => {
      if (!inicio) return;
      const dx = event.clientX - inicio.x, dy = event.clientY - inicio.y;
      inicio = undefined;
      if (Math.abs(dx) < 35 || Math.abs(dx) <= Math.abs(dy)) return;
      const list = variantsOf(camFamily), direction = dx < 0 ? 1 : -1;
      const index = list.findIndex(v => v.id === camVariant);
      pickCam(camFamily, list[(index + direction + list.length) % list.length].id);
      dispatchEvent(new CustomEvent('flip:paso-variante', { detail: direction }));
      const swallow = click => { click.stopImmediatePropagation(); };
      currentKey.addEventListener('click', swallow, { once: true, capture: true });
      setTimeout(() => currentKey.removeEventListener('click', swallow, true), 0);
    });


    const changes = new MutationObserver(paintNav);
    changes.observe(looks, { subtree: true, attributes: true, attributeFilter: ['class'] });
    changes.observe(variants, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    changes.observe(groups, { attributes: true, attributeFilter: ['data-en'] });
    changes.observe(body, { attributes: true, attributeFilter: ['data-tab', 'data-modo', 'data-look', 'data-piel'] });
    let editing = body.classList.contains('cam-edit-open');
    new MutationObserver(() => {
      const active = body.classList.contains('cam-edit-open');
      if (active === editing) return;
      editing = active;
      paintNav();
    }).observe(body, { attributes: true, attributeFilter: ['class'] });
    paintNav();
  }
  mountCameraNav();
  // Ya con la banda puesta: en CÁMARA la fila clásica va oculta y su foto no se pide hasta que la fila
  // se ve (PORTAL, o un look puesto); fuera de CÁMARA se ve desde ya y la pide como siempre.
  looks.querySelectorAll('.look[data-family]').forEach(tile => {
    tile.firstChild.style.backgroundImage = lookPhoto(tile.dataset.family, tile.dataset.variant);
  });

  document.addEventListener('DOMContentLoaded', () => {
    const mascota = $('deckShutter').querySelector('.silueta');
    if (!mascota) return;
    // La textura conserva su tamaño en píxeles CSS al reducir la silueta.
    const { width, height } = mascota.viewBox.baseVal;
    const patterns = [...mascota.querySelectorAll('pattern')];
    new ResizeObserver(() => {
      const box = getComputedStyle(mascota);
      const escala = Math.min(parseFloat(box.width) / width, parseFloat(box.height) / height);
      if (!(escala > 0)) return;
      const transform = 'scale(' + 1 / escala + ')';
      for (const pattern of patterns) pattern.setAttribute('patternTransform', transform);
    }).observe(mascota);
  }, { once: true });

  // Prueba con personas: el cronómetro y el recuento viven en esta página.
  if (new URLSearchParams(location.search).get('medir') === '1') {
    const tasks = [
      'Pon la película en blanco y negro de grano fino.',
      'Pon PÍXEL FINO.',
      'Vuelve a la cámara de antes.',
      'Guarda este look como favorito.',
      'Toma una foto y encuéntrala en el carrete.',
    ];
    const study = el('dialog', { class: 'nav-dialog nav-study', 'aria-labelledby': 'navStudyTitle' });
    const sheet = el('section', { class: 'nav-panel' }, '<h2 id="navStudyTitle"></h2><div class="nav-study-content"></div>');
    const badge = el('button', { type: 'button', class: 'nav-study-key', 'aria-haspopup': 'dialog' }, 'MEDIR');
    study.append(sheet);
    document.body.append(study, badge);
    const heading = sheet.firstElementChild, panel = heading.nextElementSibling;
    const results = [];
    let started = null, touches = 0, pending;
    function show() {
      panel.replaceChildren();
      if (results.length === tasks.length) {
        heading.textContent = 'RESUMEN';
        const output = el('textarea', { readonly: '', 'aria-label': 'Resumen para copiar', rows: '8' });
        output.value = ['Cámara · ' + document.body.dataset.piel,
          ...results.map((r, i) => (i + 1) + ' · ' + r.s.toFixed(1) + ' s · ' + r.t + ' toques · ' + (r.ok ? 'llegó' : 'no llegó'))].join('\n');
        const copy = el('button', { type: 'button' }, 'COPIAR');
        copy.addEventListener('click', async () => {
          output.select();
          try { await navigator.clipboard.writeText(output.value); copy.textContent = 'COPIADO'; } catch (_) { /* Puede copiarse desde la selección. */ }
        });
        const close = el('button', { type: 'button' }, 'CERRAR');
        close.addEventListener('click', () => study.close());
        panel.append(output, copy, close);
      } else {
        heading.textContent = 'ENCARGO ' + (results.length + 1) + ' DE ' + tasks.length;
        const task = el('p');
        task.textContent = tasks[results.length];
        const start = el('button', { type: 'button' }, 'EMPIEZA');
        start.addEventListener('click', () => {
          touches = 0;
          pending = null;
          started = performance.now();
          badge.textContent = 'LLEGÓ';
          badge.removeAttribute('aria-haspopup');
          study.close();
        });
        panel.append(task, start);
      }
      const primera = window.flipMedirPrimera?.resultados;
      if (primera?.foto) {
        const resumen = el('details');
        resumen.append(el('summary', {}, 'Primera sesión'));
        const lectura = el('p');
        lectura.textContent = 'Foto: ' + primera.foto.toques + ' toques en ' + (primera.foto.ms / 1000).toFixed(1) + ' s. ' +
          (primera.guia ? 'Tres fichas en ' + (primera.guia.ms / 1000).toFixed(1) + ' s.' : 'Aún no se prueban tres fichas distintas.');
        const cerrar = el('button', { type: 'button' }, 'Cerrar');
        cerrar.onclick = () => study.close();
        resumen.append(lectura, cerrar); panel.prepend(resumen);
      }
      if (!study.open) study.showModal();
    }
    badge.addEventListener('click', () => {
      if (started === null) return show();
      const entry = { t: touches, s: (performance.now() - started) / 1000 };
      started = null;
      badge.textContent = 'MEDIR';
      badge.setAttribute('aria-haspopup', 'dialog');
      heading.textContent = '¿LLEGÓ SIN AYUDA?';
      panel.replaceChildren();
      for (const [label, ok] of [['SÍ', true], ['NO', false]]) {
        const answer = el('button', { type: 'button' }, label);
        answer.addEventListener('click', () => {
          results.push({ ...entry, ok });
          if (results.length === tasks.length) badge.textContent = 'RESUMEN';
          show();
        });
        panel.append(answer);
      }
      study.showModal();
    });
    study.addEventListener('cancel', event => event.preventDefault());
    study.addEventListener('keydown', event => event.stopPropagation());
    addEventListener('pointerdown', event => {
      if (started === null || !event.isTrusted || !event.isPrimary || event.button !== 0 || badge.contains(event.target)) return;
      pending = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }, true);
    addEventListener('pointerup', event => {
      if (pending?.id !== event.pointerId) return;
      if (event.isTrusted && Math.hypot(event.clientX - pending.x, event.clientY - pending.y) < 15) touches++;
      pending = null;
    }, true);
    addEventListener('pointercancel', event => { if (pending?.id === event.pointerId) pending = null; }, true);
  }
})();
