// Consolas de cámara y módulos. Las fichas y la rueda gobiernan los controles originales.
(() => {
  'use strict';
  const host = document.getElementById('palettes');
  if (!host) return;
  const $ = id => document.getElementById(id);
  const feel = () => window.flipFeel || null;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const FAMILY_PANES = ['dsiEditPanel', 'dlpEditPanel', 'oscamEditPanel', 'caskiaEditPanel', 'auto03EditPanel', 'stampEditPanel', 'pressEditPanel', 'filmEditPanel', 'fxEditPanel'];
  const PANES = FAMILY_PANES.concat(['camMobileUtilityDock', 'camStickerPanel', 'palColorTabs']);
  // (v166 bandeja: TOMA junta las teclas de captura de FILM —DREAMCAM, PROTEGER, DOBLE, FALSO COLOR,
  //  FLASH— en una pestaña propia, solo con la banda de cámara de un nivel)
  const SECTIONS = [['cam', 'CÁMARA'], ['toma', 'TOMA'], ['head', 'CABEZAL'], ['film-body', 'CUERPO'], ['film-out', 'SALIDA'], ['color', 'COLOR'], ['frame', 'CUADRO'], ['stickers', 'PEGATINAS']];
  // ── Construcción (una vez) ─────────────────────────────────────────────────
  host.classList.add('cs');
  for (const id of PANES) { const pane = $(id); if (pane) pane.classList.add('cs-pane'); }
  const bar = document.createElement('div');
  bar.id = 'csSections';
  bar.setAttribute('role', 'tablist');
  bar.setAttribute('aria-label', 'Secciones de ajustes');
  bar.innerHTML = SECTIONS.map(([key, label]) => `<button class="cs-key" type="button" role="tab" data-sec="${key}">${label}</button>`).join('');
  host.appendChild(bar);
  const done = $('btnCamEditClose');
  if (done) {
    done.className = 'camera-back';
    done.dataset.feel = 'key';
    done.setAttribute('aria-label', 'Volver a cámaras');
    done.textContent = '‹ Cámaras';
    $('shellTop').prepend(done);
  }

  const knobs = [], toggles = [], selectors = [];
const make = (tag, className) => Object.assign(document.createElement(tag), {className});
  const nameOf = e => e.name || (e.label ? e.label() : e.row.querySelector('[class$="-lbl"], .cs-lbl, .zoom-label, .fps-toggle label')?.textContent.trim()) || '';
  const current = e => e.input ? shown(e) : e.box ? (e.box.checked ? 'SÍ' : 'NO') : e.options[activeIndex(e.options)].textContent.trim();

  function stops(e) {
    if (!e.input) return e.options?.map(b => b.textContent.trim());
    const id = e.input.id;
    const table = {filmFormat:'FORMATS',filmPaper:'PAPERS',filmFilter:'FILTERS',filmToner:'TONERS',filmLight:'LIGHTS'}[id];
    if (table && typeof camFamily !== 'undefined' && camFamily === 'FILM') return window.flipFilmPhysics?.[table]?.slice(0, +e.input.max + 1).map(v => v.name);
    if (id === 'filmGrain') return ['NO','SÍ'];
    if (id === 'dreamSweep') return window.flipDream?.times.map(time => time.label);
    if (id === 'dsiTrama') return DSI_TRAMAS.map(v => v.label);
    if (e.row?.dataset.fx) {
      const cfg = FX_CAM_CTRLS[e.row.dataset.fx].find(c => c.id === e.row.dataset.fxId);
      if (cfg?.options || cfg?.bool) return Array.from({length:cfg.max - cfg.min + 1}, (_,i) => _fxCamText(cfg, cfg.min + i));
    }
    return null;
  }
  function scale(e) {
    if (e.input) return escala(e.input);
    return {min:0,max:e.options.length-1,step:1,cur:activeIndex(e.options),val:Number,pos:Number};
  }
  const factory = (e,s) => e.input ? s.pos(e.input.defaultValue) : e.initial;
  // Al encajar la tira, conserva una fracción legible de la ficha a cada lado.
  const GAP = 8, PEEK = 17;
  function stripLayout(width, natural) {
    const n = natural.length;
    const maxFull = Math.min(n-1, Math.max(1, Math.floor((width-PEEK)/(78+GAP))));
    for (let full=maxFull; full>=1; full--) {
      const upper = Math.max(64, Math.floor((width-(full+1)*GAP-2*PEEK)/full));
      for (let base=upper; base>=64; base--) {
        const sizes = natural.map(w => Math.max(base,w));
        const insets = Array(n).fill(null);
        const covered = Array(n).fill(false);
        const span = start => sizes.slice(start,start+full).reduce((sum,w) => sum+w,0);
        // La primera y la última ficha absorben solo lo necesario para el asomo del extremo.
        const startPeek = width-span(0)-full*GAP, endPeek = width-span(n-full)-full*GAP;
        if (Math.min(startPeek,endPeek)<PEEK) continue;
        sizes[0] += Math.max(0,startPeek - (sizes[full]/2-1));
        sizes[n-1] += Math.max(0,endPeek - (sizes[n-full-1]/2-1));
        covered.fill(true,0,full);
        covered.fill(true,n-full);
        for (let i=1;i+full<n;i++) {
          // Lo que queda tras las fichas enteras y sus huecos se divide entre los dos cortes.
          const room = width - span(i) - (full+1)*GAP;
          const low = Math.max(PEEK,room - (sizes[i+full]/2-1));
          const high = Math.min(sizes[i-1]/2-1,room-PEEK);
          if (low>high) continue;
          insets[i] = GAP + clamp(room/2,low,high);
          covered.fill(true,i,i+full);
        }
        if (covered.every(Boolean)) return {sizes,insets};
      }
    }
    return null;
  }
  function fitStrip(strip) {
    const width = strip.getBoundingClientRect().width;
    const chips = [...strip.children];
    if (!width || !chips.length) return;
    const css = getComputedStyle(chips[0]);
    const edges = [css.paddingLeft,css.paddingRight,css.borderLeftWidth,css.borderRightWidth].reduce((sum,v) => sum+parseFloat(v),0);
    const natural = chips.map(chip => Math.max(64,Math.ceil(Math.max(
      chip.firstElementChild.getBoundingClientRect().width,
      chip.lastElementChild.getBoundingClientRect().width) + edges)));
    const total = natural.reduce((sum,n) => sum+n,(chips.length-1)*GAP);
    const shape = [width,...natural].join('/');
    if (strip.fitShape===shape) return;
    strip.fitShape = shape;
    const layout = total>width ? stripLayout(width,natural) : null;
    strip.classList.toggle('cs-peek',!!layout);
    if (!layout) return;
    chips.forEach((chip,i) => {
      const inset = layout.insets[i];
      chip.style.setProperty('--cs-chip-width',layout.sizes[i]+'px');
      chip.style.setProperty('--cs-snap-inset',(inset || 0)+'px');
      chip.style.setProperty('--cs-align',i===0 || inset!==null ? 'start' : i===chips.length-1 ? 'end' : 'none');
    });
  }
  const fits = new Set();
  let fitFrame = 0;
  function queueFit(strip) {
    fits.add(strip);
    if (fitFrame) return;
    fitFrame = requestAnimationFrame(() => {
      fitFrame = 0;
      for (const el of fits) if (el.isConnected) fitStrip(el);
      fits.clear();
    });
  }
  const stripObserver = new ResizeObserver(entries => {
    for (const {target} of entries) fitStrip(target);
  });


  function bankFor(parent) {
    const root = make('div','cs-bank'), strip = make('div','cs-strip'), line = make('div','cs-line');
    const output = make('strong','cs-output'), names = make('span','cs-neighbors'), segments = make('div','cs-segments');
    const wheel = make('div','cs-wheel'), track = make('i','cs-track'), mark = make('i','cs-factory');
    wheel.tabIndex = 0;
    wheel.dataset.feel = 'none';
    wheel.setAttribute('role','slider');
    wheel.setAttribute('aria-orientation','horizontal');
    const wheelValue = make('strong','cs-wheel-value');
    // (v166 bandeja: el nombre del parámetro también va sobre la rueda; fuera de la bandeja, oculto)
    const wheelName = make('strong','cs-wheel-name');
    wheel.append(track, mark, wheelName, wheelValue);
    line.append(output, names, segments);
    root.append(strip,line,wheel);
    parent.prepend(root);
    const bank = {root,strip,wheel,track,mark,output,wheelValue,wheelName,names,segments,items:[],saved:new Map()};
    wheel.bank = bank;
    stripObserver.observe(strip);
    return bank;
  }
  function chipFor(e) {
    const chip = e.chip = make('button', 'cs-chip');
    chip.type = 'button';
    chip.parameter = e;
    if (e.input) chip.dataset.input = e.input.id;
    if (e.toggle) chip.setAttribute('role','switch');
    const label = make('span','cs-name'), value = make('b','cs-number');
    chip.append(label,value);
    e.chipName = label;
    e.chipValue = value;
    chip.addEventListener('click', () => {
      if (e.toggle) { flip(e); paint(e); }
      else select(e.bank,e);
    });
    chip.addEventListener('focus', () => { if (!e.toggle) select(e.bank,e); });
    return chip;
  }
  function fill(bank, items, key) {
    for (const e of items) {
      e.bank = bank;
      if (!e.chip) chipFor(e);
    }
    if (items.length !== bank.items.length || items.some((e,i) => bank.items[i] !== e)) {
      bank.strip.replaceChildren(...items.map(e => e.chip));
      bank.strip.fitShape = null;
      bank.items = items;
    }
    bank.key = key;
    const saved = bank.saved.get(key);
    select(bank, items.includes(saved) ? saved : items.find(e => !e.toggle));
    bank.root.hidden = !items.length;
    items.forEach(paint);
    if (items.length) queueFit(bank.strip);
  }
  function select(bank,e) {
    if (!bank) return;
    if (hold && hold.wheel === bank.wheel && hold.e !== e) {
      if (hold.changed) commit(hold.e);
      bank.wheel.classList.remove('is-held');
      hold = null;
    }
    const changed = bank.active !== e;
    bank.active = e;
    if (e) bank.saved.set(bank.key,e);
    for (const item of bank.items) if (!item.toggle) item.chip.setAttribute('aria-pressed',String(item === e));
    bank.wheel.hidden = bank.output.parentElement.hidden = !e;
    if (e) {
      const labels = stops(e);
      if (changed && e.chip.isConnected) {
        const tile = e.chip.getBoundingClientRect(), strip = bank.strip.getBoundingClientRect();
        if (tile.left < strip.left) bank.strip.scrollLeft += tile.left-strip.left;
        else if (tile.right > strip.right) bank.strip.scrollLeft += tile.right-strip.right;
      }
      bank.labels = labels;
      const short = labels && labels.length <= 3 ? labels : [];
      const signature = JSON.stringify(short);
      if (bank.segments.dataset.labels !== signature) {
        bank.segments.dataset.labels = signature;
        bank.segments.replaceChildren(...short.map((text,i) => {
          const button = make('button','cs-segment');
          button.type = 'button';
          button.textContent = text;
          button.onclick = () => { const item = bank.active, s = scale(item); if (setValue(item,s.min+i*s.step)) commit(item); };
          return button;
        }));
      }
      paint(e);
    }
  }
  function paint(e) {
    if (!e.chip) return;
    const text = current(e), name = nameOf(e);
    if (e.chipValue.textContent !== text || e.chipName.textContent !== name) queueFit(e.bank.strip);
    setText(e.chipName,name);
    setText(e.chipValue,text);
    if (e.toggle) { e.chip.setAttribute('aria-checked',String(e.toggle.getAttribute('aria-checked') === 'true')); return; }
    const b = e.bank;
    if (b.active !== e) return;
    const s = scale(e), index = Math.round((s.cur-s.min)/s.step);
    const unit = e.input?.id === 'camFpsSlider' ? ' fps' : ['filmEv','filmCopy'].includes(e.input?.id) ? ' EV' : '';
    setText(b.output,text + unit);
    setText(b.wheelValue,text + unit);
    setText(b.wheelName,name);
    const names = b.labels;
    setText(b.names,names && names.length > 3 ? [names[index-1] && ('‹ ' + names[index-1]),names[index+1] && (names[index+1] + ' ›')].filter(Boolean).join('   ') : '');
    b.wheel.setAttribute('aria-label',name);
    b.wheel.setAttribute('aria-valuenow',String(s.cur));
    b.wheel.setAttribute('aria-valuemin',String(s.min));
    b.wheel.setAttribute('aria-valuemax',String(s.max));
    b.wheel.setAttribute('aria-valuetext',text + unit);
    b.track.style.transform = 'translateX('+(-(index % 5)*12)+'px)';
    b.mark.style.transform = 'translateX('+((factory(e,s)-s.cur)/s.step*12)+'px)';
    Array.from(b.segments.children).forEach((btn,i) => btn.setAttribute('aria-pressed',String(i===index)));
  }


  function span(className, text) { const el = document.createElement('span'); el.className = className; el.textContent = text || ''; return el; }
  function toggleEl() {
    const toggle = document.createElement('div');
    toggle.className = 'cs-toggle';
    toggle.tabIndex = 0;
    toggle.setAttribute('role', 'switch');
    toggle.appendChild(document.createElement('i'));
    return toggle;
  }
  const ranges = [];
  for (const id of FAMILY_PANES) { const pane = $(id); if (pane) ranges.push(...pane.querySelectorAll('input[type="range"]')); }
  for (const id of ['camFpsSlider', 'camZoomSlider']) { const input = $(id); if (input) ranges.push(input); }
  for (const input of ranges) {
    const row = input.closest('[class$="-ctrl-row"]') || input.parentElement;
    row.classList.add('cs-slot');
    knobs.push({ input, row });
  }
  // Interruptores: la casilla de la cadencia y los pares de botones (uno u otro).
  function makeToggle(row, label) {
    const toggle = toggleEl();
    row.classList.add('cs-slot');
    row.insertBefore(toggle, row.firstChild);
    if (label && !row.querySelector('[class$="-lbl"]')) row.appendChild(span('cs-lbl', label));
    return toggle;
  }
  const fpsBox = $('camFpsToggle'), fpsRow = $('camFpsCtrl');
  if (fpsBox && fpsRow) {
    const toggle = makeToggle(fpsRow, '');
    toggles.push({ toggle, box: fpsBox, row: fpsRow, name: 'LIMITAR CUADROS' });
  }
  // (sellos/etiqueta · estampillas: el matasellos es otro interruptor, como el marco)
  for (const [selector, label] of [['[data-stampframe]', 'MARCO'], ['[data-stamppost]', 'MATASELLOS'], ['.dlp-col-btn', 'COLOR']]) {
    const first = host.querySelector(selector);
    if (!first) continue;
    const row = first.closest('[class$="-row"]');
    const options = [...row.querySelectorAll('button')];
    const toggle = makeToggle(row, label);
    const value = row.appendChild(span('cs-val', ''));
    toggles.push({ toggle, options, row, value });
  }
  // Selectores de tres posiciones: los grupos de AUTO 03.
  for (const row of host.querySelectorAll('#auto03EditPanel .auto03-row')) {
    const options = [...row.querySelectorAll('button')];
    if (options.length < 2) continue;
    row.classList.add('cs-slot');
    const defaults = ['STANDARD','CLASSIC','CCD','OFF'];
    selectors.push({ options, row, initial: Math.max(0,options.findIndex(b => defaults.includes(b.textContent.trim()))) });
  }
  // Teclas: los grupos de opciones que conviene ver enteros.
  // (estampillas: el juego de franjas del sello de PRINT comparte fila con su NOMBRE, que se escribe ahí)
  for (const [selector, label, share] of [['[data-stamppal]', '', 3], ['#stampNameRow', '', 2], ['#oscamColorRow', 'COLOR', 3], ['#camAspect', 'FORMATO', 0],
    ['#camStickerToolRow', '', 0], ['.cam-stk-reset-row', '', 0], ['#camStickerSelRow', '', 0]]) {
    const hit = host.querySelector(selector);
    if (!hit) continue;
    const row = hit.matches('button') ? hit.closest('[class$="-row"]') : hit;
    row.classList.add('cs-keys');
    if (label) row.dataset.csLabel = label;
    if (share) { row.dataset.csShare = '1'; row.style.setProperty('--cs-share', String(share)); }
  }
  host.querySelectorAll('.pal-tab-row button, #palSlotActions button').forEach(button => button.classList.add('cs-key'));

  // ── Estado ────────────────────────────────────────────────────────────────
  // Un mando con «data-orden» recorre esa lista de valores, en ese orden y uno por muesca (la VELOCIDAD de FILM
  // pone AUTO antes que los tiempos rápidos sin cambiar lo que significa cada valor guardado). Sin ella, la de siempre.
  function escala(input) {
    const orden = input.dataset.orden ? input.dataset.orden.split(',').map(Number) : null;
    if (orden) return { min: 0, max: orden.length - 1, step: 1, cur: Math.max(0, orden.indexOf(Number(input.value))), val: p => orden[p], pos: v => Math.max(0, orden.indexOf(Number(v))) };
    return { min: Number(input.min || 0), max: Number(input.max || 100), step: Number(input.step) > 0 ? Number(input.step) : 1, cur: Number(input.value), val: p => p, pos: Number };
  }
  const ratioOf = input => { const { min, max, cur } = escala(input); return max > min ? clamp((cur - min) / (max - min), 0, 1) : 0; };
  const shown = entry => { if (entry.text) return entry.text(); const el = entry.row.querySelector('[class$="-val"], .fps-val, .zoom-val'); return el ? el.textContent.trim() : String(entry.input.value); };
  const isOn = el => el.classList.contains('active') || el.classList.contains('is-on') || el.classList.contains('on') || el.getAttribute('aria-pressed') === 'true';
  const activeIndex = options => Math.max(0, options.findIndex(isOn));
  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  function syncToggle(entry) {
    const on = entry.box ? entry.box.checked : activeIndex(entry.options) === 1;
    entry.toggle.setAttribute('aria-checked', String(on));
    entry.toggle.setAttribute('aria-label', nameOf(entry));
    if (entry.value) setText(entry.value, entry.options[activeIndex(entry.options)].textContent.trim());
    if (entry.box) entry.row.classList.toggle('is-off', !on);
  }
  const visible = el => !!el && el.style.display !== 'none' && !(el.id === 'palColorTabs' && el.classList.contains('cam-color-hidden'));
  const filmPane = $('filmEditPanel');
  const dreamStyle = document.createElement('style');
  dreamStyle.textContent = `
    body[data-tab="cam"] #palettes[data-sec="film-body"] #filmEditPanel[data-dream] > .cs-slot[data-film-body]:not([data-dream-control]),
    body[data-tab="cam"] #palettes[data-sec="film-body"] #filmEditPanel[data-dream] #btnFilmFalso,
    body[data-tab="cam"] #palettes #filmEditPanel[data-dream] #filmCapturaKeys > :is(#btnFilmProteger, #btnFilmDoble, #btnFilmFlash) { display: none !important; }
    body[data-tab="cam"] #palettes #filmCapturaKeys #btnFilmDream { text-transform: uppercase !important; }
    body[data-tab="cam"] #palettes #filmCapturaKeys #btnFilmDream[hidden] { display: none !important; }
    body[data-tab="cam"] #palettes #filmEditPanel[data-dream] #btnFilmDream { max-width: 148px; }
    body[data-tab="cam"] #palettes:not([data-sec="film-body"]) #btnDreamOff { display: none !important; }
  `;
  document.head.appendChild(dreamStyle);
  function available(sec) {
    if (sec === 'cam') return FAMILY_PANES.some(id => { const pane = $(id); return pane && pane.style.display === 'block'; });
    if (sec === 'head') return filmPane && filmPane.style.display === 'block' && !!filmPane.querySelector('[data-film-copy]:not([hidden])');
    // CUERPO: lo que es de la cámara y no de la película (velocidad, enfoque, acutancia).
    if (sec === 'film-body') return filmPane && filmPane.style.display === 'block' && !!filmPane.querySelector('[data-film-body]:not([hidden])');
    if (sec === 'film-out') return filmPane && filmPane.style.display === 'block';
    if (sec === 'toma') return document.body.classList.contains('camara-un-nivel') && filmPane && filmPane.style.display === 'block'
      && !!filmPane.querySelector('#filmCapturaKeys > button:not([hidden])');
    if (sec === 'color') return visible($('palColorTabs'));
    return true;
  }
  function setSection(sec) {
    if (!available(sec)) sec = SECTIONS.map(s => s[0]).find(available);
    host.dataset.sec = sec;

    bar.querySelectorAll('[data-sec]').forEach(key => {
      const on = key.dataset.sec === sec;
      key.hidden = !available(key.dataset.sec);
      key.classList.toggle('is-on', on);
      key.setAttribute('aria-selected', String(on));
    });
    syncCamera();
  }
  const cameraEntries = [...knobs,...selectors,...toggles];
  const cameraBanks = new Map();
  for (const entry of cameraEntries) {
    entry.pane = entry.row.closest('.cs-pane');
    entry.row.inert = true;
  }
  function syncCamera() {
    if (!document.body.classList.contains("cam-edit-open")) return;
    if (!cameraBanks.size) {
      for (const { pane } of cameraEntries) {
        if (!cameraBanks.has(pane)) cameraBanks.set(pane, bankFor(pane));
      }
    }
    for (const [pane,bank] of cameraBanks) {
      if (!pane.offsetParent) continue;
      const items = cameraEntries.filter(e => e.pane===pane && e.row.offsetParent);
      fill(bank,items,camFamily+'/'+host.dataset.sec);
    }
  }
  function sync() {
    toggles.forEach(syncToggle);
    setSection(host.dataset.sec || 'cam');
  }
  // La consola ocupa el pupitre, sin pisar el visor: se ajusta al ancho y al alto que tiene.
  function layout() {
    const deck = $('camDeck');
    const room = deck ? deck.getBoundingClientRect().height : 256;
    // (camara v137: la placa mide 384 × 276 —antes 240—: las teclas y las pestañas pasan a 42 de alto, el dedo; ver gestos.js)
    const unit = clamp(Math.min((innerWidth - 12) / 384, (room - 8) / 276), 0.72, 1.22);
    host.classList.toggle('cs-compact', unit < .97);
    host.classList.toggle('cs-low', unit < .8);
    host.style.setProperty('--cu', unit.toFixed(4) + 'px');
    // El marco de las teclas, en píxeles enteros de la pantalla: si no, se le ven las costuras.
    const dpr = window.devicePixelRatio || 1, snap = n => (Math.max(1, Math.round(n * unit * dpr)) / dpr).toFixed(4) + 'px';
    host.style.setProperty('--cs-kb', snap(18));
    host.style.setProperty('--cs-ko', snap(6));
  }

  // ── Mandos ────────────────────────────────────────────────────────────────
  function readout(entry) {
    const shell = window.flipShell;
    if (shell && shell.readout) shell.readout(nameOf(entry), current(entry), entry.input ? ratioOf(entry.input) : null);
  }
function commit(e) {
    if (e.input) e.input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function setValue(e,next,x,quiet) {
    const s = scale(e), pos = clamp(s.min + Math.round((next-s.min)/s.step)*s.step,s.min,s.max);
    if (Math.abs(pos-s.cur) < s.step/1000) return false;
    if (e.input) {
      e.input.value = String(+s.val(pos).toFixed(6));
      e.input.dispatchEvent(new Event('input',{bubbles:true}));
    } else e.options[pos].click();
    paint(e);
    if (!quiet && feel()) {
      const at = pos===s.min ? 'min' : pos===s.max ? 'max' : '';
      const home = factory(e,s), crossed = pos!==s.cur && (s.cur<home && pos>=home || s.cur>home && pos<=home);
      const gate = e.input?.id==='filmFormat' && (s.cur>=2 && pos<=1 ? 'gateIn' : s.cur<=1 && pos>=2 ? 'gateOut' : '');
      if (gate) { feel().edge(e,''); feel().tap(gate,'down',x); }
      else if (!feel().edge(e,at,x)) {
        feel().detent(x,(pos-s.min)/(s.max-s.min || 1),crossed);
      }
      if (at && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const dx = at==='min' ? 7 : -7;
        e.bank.track.animate([{translate:dx+'px'},{translate:'0px'}],{duration:130});
      }
    }
    readout(e);
    return true;
  }
  let hold = null, lastTap = null, fromChip = null;
  function engage(wheel, e, ev, transferred = false) {
    wheel.setPointerCapture(ev.pointerId);
    wheel.focus({preventScroll:true});
    wheel.classList.add('is-held');
    const s = scale(e);
    hold = {wheel,e,id:ev.pointerId,x:ev.clientX,y:ev.clientY,last:ev.clientX,time:ev.timeStamp,position:s.cur,
      count:(s.max-s.min)/s.step,width:wheel.clientWidth,moved:false,changed:false,transferred};
  }
  document.addEventListener('pointerdown',ev => {
    if (hold || fromChip || ev.button>0) return;
    const wheel = ev.target.closest('.cs-wheel');
    if (wheel?.bank.active) {
      ev.preventDefault();
      engage(wheel,wheel.bank.active,ev);
      return;
    }
    const e = ev.target.closest('.cs-chip')?.parameter;
    if (e && !e.toggle) fromChip = {e,id:ev.pointerId,x:ev.clientX,y:ev.clientY};
  });
  document.addEventListener('pointermove',ev => {
    // La tira conserva el desplazamiento nativo. Bajar desde una ficha hasta la rueda
    // permite elegir y ajustar con el mismo contacto, incluso después de buscar la ficha.
    if (fromChip?.id === ev.pointerId) {
      const {e,x,y} = fromChip, dx = Math.abs(ev.clientX-x), dy = ev.clientY-y;
      if (dx >= 6 && dx >= dy) fromChip = null;
      else if (dy >= 8) {
        const wheel = e.bank.wheel, r = wheel.getBoundingClientRect();
        if (ev.clientY >= r.top && ev.clientY <= r.bottom && ev.clientX >= r.left && ev.clientX <= r.right) {
          fromChip = null;
          select(e.bank,e);
          engage(wheel,e,ev,true);
        }
      }
    }
    const h = hold;
    if (!h || ev.pointerId!==h.id) return;
    if (!h.moved && Math.abs(ev.clientX-h.x)<6) return;
    h.moved = true;
    lastTap = null;
    const dx = ev.clientX-h.last, speed = Math.abs(dx)/Math.max(1,ev.timeStamp-h.time);
    const s = scale(h.e), fine = Math.max(6,Math.min(24,h.width/Math.max(1,h.count)));
    const gain = 1 + clamp((speed-.35)/.7,0,1)*(Math.max(1,h.count*fine/h.width)-1);
    h.position = clamp(h.position+dx/fine*gain*s.step,s.min,s.max);
    h.last = ev.clientX; h.time = ev.timeStamp;
    if (setValue(h.e,h.position,ev.clientX)) h.changed = true;
  });
  function release(ev) {
    if (ev.type === 'lostpointercapture' && ev.target !== hold?.wheel) return;
    if (fromChip?.id === ev.pointerId) fromChip = null;
    const h = hold;
    if (!h || ev.pointerId!==h.id) return;
    hold = null;
    h.wheel.classList.remove('is-held');
    if (h.changed) commit(h.e);
    if (ev.type!=='pointerup' || h.transferred || h.moved || Math.hypot(ev.clientX-h.x,ev.clientY-h.y)>=6) { lastTap=null; return; }
    if (lastTap?.e === h.e && ev.timeStamp-lastTap.at<340 && Math.abs(ev.clientX-lastTap.x)<24) {
      if (setValue(h.e,factory(h.e,scale(h.e)),ev.clientX,true)) { commit(h.e); feel()?.tap('slide','down',ev.clientX); }
      lastTap = null;
    } else lastTap = {e:h.e,at:ev.timeStamp,x:ev.clientX};
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) document.addEventListener(type,release);
  document.addEventListener('wheel',ev => {
    const e = ev.target.closest('.cs-wheel')?.bank.active;
    if (!e) return;
    ev.preventDefault();
    const s = scale(e);
    if (setValue(e,s.cur+Math.sign(ev.deltaX || -ev.deltaY)*s.step,ev.clientX)) commit(e);
  },{passive:false});
  document.addEventListener('keydown',ev => {
    const ctrl = ev.target.closest('.cs-chip,.cs-wheel');
    if (!ctrl) return;
    const e = ctrl.bank?.active || [...knobs,...selectors].find(it=>it.chip===ctrl);
    const dir = {ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1}[ev.key];
    if (!e || (!dir && ev.key!=='Home' && ev.key!=='End')) return;
    ev.preventDefault();
    const s = scale(e);
    if (setValue(e,ev.key==='Home'?s.min:ev.key==='End'?s.max:s.cur+dir*s.step)) commit(e);
  });


  function flip(entry) {
    if (entry.box) entry.box.click();
    else entry.options[activeIndex(entry.options) === 1 ? 0 : 1].click();
    syncToggle(entry);
    const shell = window.flipShell;
    if (shell && shell.readout) shell.readout(entry.name || nameOf(entry), entry.value ? entry.value.textContent : (entry.box.checked ? 'SÍ' : 'NO'), null);
  }
  document.addEventListener('click', event => {
    if (!event.target.closest) return;
    const toggle = event.target.closest('.cs-toggle');
    if (toggle) { const entry = toggles.find(t => t.toggle === toggle); if (entry) flip(entry); return; }
    const tab = event.target.closest('#csSections [data-sec]');
    if (tab) { setSection(tab.dataset.sec); return; }
    // Una tecla de opción: el piloto de su grupo cambia en cuanto la app la da por elegida.
    if (event.target.closest('#palettes .cs-keys, #palettes .cs-pane')) setTimeout(sync, 0);
  });
  // Un valor que cambia por otra vía (restaurar ajustes, otra cámara) actualiza su ficha.
  document.addEventListener('input', event => { const entry = knobs.find(k => k.input === event.target); if (entry) paint(entry); });

  // ── Enganches ─────────────────────────────────────────────────────────────
  if (typeof _applyCamState === 'function') {
    const apply = _applyCamState;
    _applyCamState = function () { const out = apply.apply(this, arguments); if (wasOpen) sync(); return out; };
  }
  let wasOpen = false;
  const vigilaMandos = new MutationObserver(records => {
    if (wasOpen && records.some(r => r.target.parentElement?.closest('.cs-slot') || r.target.matches?.('.cs-slot'))) syncCamera();
  });
  new MutationObserver(() => {
    const open = document.body.classList.contains('cam-edit-open');
    if (open === wasOpen) return;
    wasOpen = open;
    if (open) {
      layout();
      // (con DREAMCAM encendido, Parámetros vuelve a abrir en sus mandos: CUERPO)
      const dream = !!filmPane?.hasAttribute('data-dream') && !!window.flipDream?.active();
      host.dataset.sec = dream && available('film-body') ? 'film-body' : available('cam') ? 'cam' : available('color') ? 'color' : 'frame';
      sync();
      vigilaMandos.observe(host, { subtree: true, childList: true, characterData: true, attributes: true,
        attributeFilter: ['hidden', 'max', 'min', 'step', 'class', 'style'] });
    } else vigilaMandos.disconnect();
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', () => { if (wasOpen) layout(); });

  // ══ Las consolas de los demás módulos ═════════════════════════════════════
  // Cada panel (#sonoHUD, #wmpHUD…) conserva sus mandos de siempre, ocultos, y encima lleva una
  // placa con perillas, interruptores y teclas que los gobiernan. Qué va en cada placa:
  //   K(…)  una fila de perillas; cada cosa es un deslizador («#id») o un par de botones, que se
  //         vuelve interruptor («.contenedor|RÓTULO»);
  //   Y(…)  una fila de teclas: los botones de ese contenedor, con su rótulo;
  //   split una fila partida: perillas a la izquierda y teclas a la derecha;
  //   tail  teclas sueltas en la fila de abajo, junto a las pestañas de página.
  const K = (...items) => ({ knobs: items });
  const Y = (keys, label, perRow) => ({ keys, label, perRow });
  const RACKS = {
    sonoHUD: { pages: [{ rows: [K('.sono-presets|MODO', '.sono-row2', '#sonoMix', '#sonoChaos', '#sonoHue')] }], lamp: '#sonoAmpDot' },   // (textos v137: sin la fila PREAJUSTES)
    wmpHUD: { pages: [{ rows: [K('#wmpSens', '#wmpTrails'), { split: [Y('.wmp-presets', 'VISUAL'), Y('.flip-presets-row', 'AMBIENTE')] }] }] },
    fusionHUD: { pages: [{ rows: [{ split: [K('#fusionReact'), Y('#fusionFamRow', 'CÁMARA', 4)] }] }] },
    // (modulos v137: los colores y el aura de FLOW vivían en su barra propia; ahora, con la botonera común, aquí)
    sflowHUD: { pages: [{ rows: [K('#sflowDensity', '#sflowFill', '#sflowThresh', '#sflowDim', '#sflowTrail'), { split: [Y('#sflowColorWrap', 'COLOR'), Y('#sflowAuraWrap', 'AURA')] }] }], tail: ['#btnSflowReset'] },
    scrashControls: { pages: [
      { name: 'MODO', rows: [Y('.flip-presets-row', 'PREAJUSTES'), Y('.scrash-quick-card:nth-child(1) .sc-top-row', 'PALETA'), Y('.scrash-quick-card:nth-child(2) .sc-top-row', 'FORMATO')] },
      { name: 'DETALLE', rows: [K('#scrChroma', '#scrNeon', '#scrHue', '#scrAudioReact', '#scrSpeed'), K('#scrDrip', '#scrWave', '#scrCrush', '#scrGrain', '#scrChaos')] },
      { name: 'PROCESOS', rows: [K('#scrSmear', '#scrSpark', '#scrRgb')] },
    ], tail: ['#btnScrashAnimateQuick', '#btnScrashResetQuick'] },
  };
  const racks = [];
  const textIn = (row, selector) => { const el = row && row.querySelector(selector); return el ? el.textContent.trim() : ''; };
  const sourcesOf = (hud, selector) => { const hit = hud.querySelector(selector); return !hit ? [] : hit.matches('button') ? [hit] : [...hit.querySelectorAll('button')]; };
  const keyText = src => (src.textContent || '').replace(/\s+/g, ' ').trim();
  // La forma de un panel: qué mandos tiene ahora mismo. Si cambia (hay filas que el módulo crea al abrirse), la placa se rehace.
  function shapeOf(R) {
    const parts = [];
    const visit = spec => {
      if (spec.split) return spec.split.forEach(visit);
      if (spec.knobs) for (const item of spec.knobs) { const el = R.hud.querySelector(item.split('|')[0]); parts.push(el ? (el.matches('input') ? 'r' : 'b' + el.querySelectorAll('button').length) : '-'); }
      else parts.push(sourcesOf(R.hud, spec.keys).map(keyText).join(','));
    };
    R.cfg.pages.forEach(page => page.rows.forEach(visit));
    (R.cfg.tail || []).forEach(selector => parts.push(R.hud.querySelector(selector) ? '1' : '0'));
    return parts.join('|');
  }
  function rackKey(R, src, className) {
    const key = make('button', 'cs-key ' + (className || ''));
    key.type = 'button';
    // (modulos v137: una muestra de color lleva su color: la tecla de FLOW enseña el color, no un «●»)
    if (src.dataset.sflowColor) { key.dataset.sflowColor = src.dataset.sflowColor; key.setAttribute('aria-label', src.getAttribute('aria-label') || src.title || src.dataset.sflowColor); }
    R.keys.push({ el: key, src });
    return key;
  }
  function buildRack(R) {
    for (const list of [knobs, toggles]) for (let i = list.length - 1; i >= 0; i--) if (list[i].rack === R) list.splice(i, 1);
    for (const strip of R.rack.querySelectorAll('.cs-strip')) stripObserver.unobserve(strip);
    R.keys = [];
    R.rack.textContent = '';
    const row = spec => {
      if (spec.split) {
        const [left, ...right] = spec.split, box = make('div', 'cr-split'), col = make('div', 'cr-col');
        box.append(row(left), col);
        right.forEach(part => col.append(row(part)));
        return box;
      }
      if (spec.knobs) {
        const box = make('div', 'cr-knobs');
        let count = 0;
        for (const item of spec.knobs) {
          const [selector, fixed] = item.split('|'), src = R.hud.querySelector(selector);
          if (!src) continue;
          const slot = make('div', 'cr-slot'), lbl = span('cr-lbl'), val = span('cr-val');
          if (src.matches('input')) {
            const line = src.parentElement;
            slot.append(lbl, val);
            knobs.push({ row: slot, input: src, rack: R, lbl, val, label: () => fixed || textIn(line, '[class$="-lbl"]'), text: () => textIn(line, '[class$="-val"]') || src.value });
          } else {
            const toggle = toggleEl();
            slot.append(toggle, lbl, val);
            toggles.push({ row: slot, toggle, options: [...src.querySelectorAll('button')].slice(0, 2), rack: R, lbl, value: val, label: () => fixed || textIn(src, '[class$="-lbl"]') });
          }
          box.append(slot);
          count++;
        }
        box.style.setProperty('--cs-n', String(count));
        box.dataset.csN = String(count);
        return box;
      }
      const box = make('div', 'cr-keys');
      if (spec.label) box.dataset.label = spec.label;
      if (spec.perRow) box.style.setProperty('--cr-per', String(spec.perRow));
      for (const src of sourcesOf(R.hud, spec.keys)) box.append(rackKey(R, src));
      return box;
    };
    const pages = make('div', 'cr-pages');
    R.cfg.pages.forEach((page, index) => {
      const box = make('div', 'cr-page');
      box.dataset.page = String(index);
      page.rows.forEach(spec => box.append(row(spec)));
      if (page.rows.filter(spec => spec.knobs).length > 1) box.classList.add('is-tight');
      const items = [...knobs,...toggles].filter(e => e.rack === R && box.contains(e.row));
      if (items.length) fill(bankFor(box),items,String(index));
      pages.append(box);
    });
    R.rack.append(pages);
    if (R.cfg.pages.length > 1 || R.cfg.tail) {
      const tabs = make('div', 'cr-tabs');
      if (R.cfg.pages.length > 1) R.cfg.pages.forEach((page, index) => { const key = make('button', 'cs-key cr-tab'); key.type = 'button'; key.textContent = page.name; key.dataset.page = String(index); tabs.append(key); });
      tabs.append(make('i', 'cr-gap'));
      for (const selector of R.cfg.tail || []) { const src = R.hud.querySelector(selector); if (src) tabs.append(rackKey(R, src, 'cr-tail')); }
      R.rack.append(tabs);
    }
    if (R.lamp) R.rack.append(R.lamp);
  }
  function layoutRack(R) {
    // (modulos v137) La placa se mide contra el sitio que tiene: a lo ancho de la pantalla (como siempre) o, en
    // una columna (el teléfono en horizontal, GLITCH en la computadora), contra esa columna: así no se sale.
    const box = R.hud.clientWidth, col = box > 40 && box < innerWidth - 1;
    const unit = col ? clamp((box - 12) / 384, 0.55, 1.22) : clamp((innerWidth - 12) / 384, 0.72, 1.22), dpr = window.devicePixelRatio || 1;
    const snap = n => (Math.max(1, Math.round(n * unit * dpr)) / dpr).toFixed(4) + 'px';
    R.hud.style.setProperty('--cu', unit.toFixed(4) + 'px');
    R.hud.style.setProperty('--cs-kb', snap(18));
    R.hud.style.setProperty('--cs-ko', snap(6));
    R.hud.style.setProperty('--cs-pb', snap(26));
    R.hud.style.setProperty('--cs-po', snap(10));
  }
  function syncRack(R) {
    const shape = shapeOf(R);
    if (shape !== R.shape) { R.shape = shape; buildRack(R); }
    for (const entry of knobs) if (entry.rack === R) { setText(entry.lbl, entry.label()); setText(entry.val, entry.text()); paint(entry); }
    for (const entry of toggles) if (entry.rack === R) { setText(entry.lbl, entry.label()); syncToggle(entry); paint(entry); }
    for (const key of R.keys) {
      setText(key.el, keyText(key.src));
      key.el.classList.toggle('is-on', isOn(key.src));
      key.el.hidden = key.src.hidden || key.src.style.display === 'none';
      key.el.disabled = key.src.disabled;
    }
    R.rack.querySelectorAll('.cr-page').forEach(page => page.classList.toggle('is-on', Number(page.dataset.page) === R.page));
    R.rack.querySelectorAll('.cr-tab').forEach(tab => { const on = Number(tab.dataset.page) === R.page; tab.classList.toggle('is-on', on); tab.setAttribute('aria-pressed', String(on)); });
    // El visor del módulo llega hasta donde empieza la placa: si su alto cambia, se avisa.
    const height = Math.round(R.hud.getBoundingClientRect().height);
    if (height && height !== R.height) {
      R.height = height;
      document.documentElement.style.setProperty('--' + R.hud.id + '-h', height + 'px');
      requestAnimationFrame(() => dispatchEvent(new Event('resize')));
    }
  }
  const rackVisibility = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      if (!contentRect.width) continue;
      const R = racks.find(rack => rack.hud === target);
      layoutRack(R);
      syncRack(R);
    }
  });
  for (const id of Object.keys(RACKS)) {
    const hud = $(id);
    if (!hud) continue;
    const R = { hud, cfg: RACKS[id], rack: make('div', 'cs-rack'), keys: [], page: 0, shape: null, height: 0, lamp: RACKS[id].lamp ? hud.querySelector(RACKS[id].lamp) : null, queued: false };
    hud.classList.add('cs-host');
    hud.append(R.rack);
    racks.push(R);
    R.rack.addEventListener('click', event => {
      const tab = event.target.closest('.cr-tab');
      if (tab) { R.page = Number(tab.dataset.page); syncRack(R); return; }
      const key = R.keys.find(k => k.el === event.target.closest('.cs-key'));
      if (key) { key.src.click(); setTimeout(() => syncRack(R), 0); }
    });
    // Lo que el módulo cambie por su cuenta (otro preajuste, un rótulo, un valor) se refleja en la placa.
    new MutationObserver(records => {
      if (R.queued || records.every(record => R.rack.contains(record.target) || (record.target === hud && record.attributeName === 'style'))) return;
      R.queued = true;
      requestAnimationFrame(() => {
        R.queued = false;
        if (hud.offsetWidth) syncRack(R);
      });
    }).observe(hud, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'disabled', 'aria-pressed'] });
    rackVisibility.observe(hud);
  }

  document.fonts?.ready.then(() => document.querySelectorAll('.cs-strip').forEach(queueFit));

  window.flipConsole = {
    // Para las pruebas: la sección a la vista y los parámetros disponibles.
    state: () => ({ open: wasOpen, section: host.dataset.sec || '', sections: SECTIONS.map(s => s[0]).filter(available), unit: parseFloat(host.style.getPropertyValue('--cu')) || 1,
      knobs: knobs.filter(k => k.chip?.isConnected && k.chip.offsetParent && k.bank.items.includes(k) && getComputedStyle(k.chip).visibility === 'visible').map(k => ({ id: k.input.id, label: nameOf(k), value: Number(k.input.value) })),
      racks: racks.filter(R => R.rack.offsetParent).map(R => ({ id: R.hud.id, page: R.page, pages: R.cfg.pages.length, keys: R.keys.filter(k => !k.el.hidden).map(k => k.el.textContent + (k.el.classList.contains('is-on') ? '*' : '')) })) }),
    section: setSection,
    knob: id => { const entry = knobs.find(k => k.input && k.input.id === id); return entry?.chip || null; },
    sync,
  };
})();
