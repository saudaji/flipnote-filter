// Este módulo vive solo en el documento del motor. Sus canvases, historia y
// controles pertenecen al archivo que se está preparando.
const panes = ['dsiEditPanel', 'dlpEditPanel', 'oscamEditPanel', 'caskiaEditPanel', 'auto03EditPanel',
  'stampEditPanel', 'pressEditPanel', 'filmEditPanel', 'fxEditPanel'];
const blocked = new Set(['filmIso', 'filmFocus', 'filmVelocidad']);
const archiveFamilies = new Map([
  ['DSI', null],
  ['DLPHN', null],
  ['AUTO03', new Set(['DAY', 'FLASH'])],
  ['VFD', new Set(['STD', 'CRT', 'NEON', 'DUST'])],
  ['PRENSA', new Set(['CMYK', 'DIARIO', 'RISO'])],
  ['FILM', null],
]);
const byId = id => document.getElementById(id);
let profile, surface, ctx, source, sourceCtx, film, aspect;

function familyList() {
  return Object.entries(CAM_FAMILIES).map(([id, entry]) => ({ id,
    label: entry.displayLabel || entry.label, group: entry.grupo || 'digital',
    variants: entry.variants.map(variant => ({ id: variant.id, label: variant.label, hint: variant.hint,
      available: archiveFamilies.has(id) && (!archiveFamilies.get(id) || archiveFamilies.get(id).has(variant.id)) })),
  }));
}

function choose(family, variant) {
  const allowed = family === 'none' || familyList().find(entry => entry.id === family)?.variants.find(entry => entry.id === variant)?.available;
  profile = allowed && family !== 'none' ? { family, variant } : null;
  if (profile) _setCamFamily(family, variant);
  _resetCamEngineState('capture');
  return !!allowed;
}

function activePane() {
  return profile ? panes.map(byId).find(pane => pane.style.display === 'block') : null;
}

function items() {
  const pane = activePane();
  const entries = [];
  for (const input of pane?.querySelectorAll('input[type="range"], input[type="text"], select') ?? []) {
    const row = input.parentElement;
    if (!input.id || input.disabled || blocked.has(input.id) || row.closest('[hidden], [style*="display: none"]')) continue;
    if (input.type === 'range' && Number(input.min) >= Number(input.max)) continue;
    const section = row.hasAttribute('data-film-copy') ? 'Cabezal' : row.hasAttribute('data-film-body') ? 'Cuerpo' : 'Cámara';
    const label = row.querySelector('[class$="-lbl"]')?.textContent.trim() || input.getAttribute('aria-label') || '';
    if (!label) continue;
    entries.push({ key: input.id, kind: input.type, label, value: input.value, min: input.min, max: input.max,
      step: input.step || '1', initial: input.defaultValue, section,
      options: input.options ? Array.from(input.options, option => ({ value: option.value, label: option.textContent.trim() })) : null,
      shown: row.querySelector('[class$="-val"]')?.textContent.trim() || input.value });
  }
  for (const row of pane?.querySelectorAll('.auto03-row, .oscam-mode-row, .dlp-mode-row, [id="stampFrameRow"], [id="stampPostRow"]') ?? []) {
    const buttons = Array.from(row.querySelectorAll('button:not(.cs-toggle)'));
    if (buttons.length < 2 || row.closest('[hidden]')) continue;
    const label = row.querySelector('[class$="-lbl"]')?.textContent.trim() || row.dataset.csLabel;
    if (!label) continue;
    const all = Array.from(pane.querySelectorAll('button:not(.cs-toggle)'));
    const options = buttons.map(button => ({ label: button.textContent.trim(), value: String(all.indexOf(button)) }));
    const on = buttons.findIndex(button => button.matches('.active,.on,.is-on,[aria-pressed="true"]'));
    entries.push({ key: `botones-${options[0].value}`, kind: 'options', label, value: options[Math.max(0, on)].value, section: 'Cámara', options });
  }
  if (profile && (profile.family === 'DSI' || profile.family === 'VFD' && profile.variant === 'STD')) {
    const context = profile.family;
    const list = _getPaletteList(context);
    entries.push({ key: 'paleta', kind: 'options', label: 'Paleta', value: String(_getPaletteIndex(context)), section: 'Color',
      options: list.map((pal, i) => ({ label: pal.name || pal.label || `Paleta ${i + 1}`, value: String(i) })) });
  }
  return entries;
}

function change(key, value) {
  if (key === 'paleta') {
    _setPaletteIndex(profile.family, Number(value));
    return String(value);
  }
  if (key.startsWith('botones-')) {
    activePane()?.querySelectorAll('button:not(.cs-toggle)')[Number(value)]?.click();
    return String(value);
  }
  const input = byId(key);
  if (!input || !activePane()?.contains(input)) return '';
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return input.parentElement.querySelector('[class$="-val"]')?.textContent.trim() || input.value;
}

function prepare(width, height, seed = 0) {
  if (aspect !== width / height) { applyCamAspect(width, height); aspect = width / height; }
  _camEngineCore.sessionSeed = seed >>> 0;
  _resetCamEngineState('capture');
  surface ||= document.createElement('canvas');
  source ||= document.createElement('canvas');
  if (surface.width !== width || surface.height !== height) {
    surface.width = source.width = width;
    surface.height = source.height = height;
  } else if (source.width !== width || source.height !== height) {
    source.width = width;
    source.height = height;
  }
  ctx ||= surface.getContext('2d', { alpha: false });
  sourceCtx ||= source.getContext('2d', { alpha: false });
}

function paint(frame, width, height, time, audio, stamp = 0) {
  if (!profile) return frame;
  if (!surface || surface.width !== width || surface.height !== height) prepare(width, height);
  const now = Math.max(0.001, time);
  const clock = performance.now, wall = Date.now, random = Math.random;
  const seed = Math.floor(time * 1000) ^ _camEngineCore.sessionSeed;
  let entropy = seed >>> 0;
  performance.now = () => now;
  Date.now = () => stamp + Math.floor(now);
  Math.random = () => ((entropy = (Math.imul(entropy, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const changed = [];
  try {
    sourceCtx.drawImage(frame, 0, 0, width, height);
    if (profile.family === 'FILM') {
      film ||= flipFilm.archiveRenderer();
      const scale = Math.min(1, flipFilm.photoCap / Math.max(width, height));
      const look = flipFilm.settings();
      const output = film.develop(source, { ...look, stock: profile.variant, w: Math.round(width * scale),
        h: Math.round(height * scale), seed: (Math.floor(now * 24 / 1000) % 211) * 1.37, luces: look.luces / 10 });
      if (!output) throw Error('FILM requiere el revelador WebGL de FLIP');
      if (scale === 1) return output;
      ctx.drawImage(output, 0, 0, width, height);
    } else {
      for (const knob of audio ? window.flipEscucha?.mapa[profile.family]?.mandos || [] : []) {
        if (knob.ok && !knob.ok()) continue;
        const base = knob.get();
        const amount = audio[knob.band === 'high' ? 'treble' : knob.band] || 0;
        const next = Math.min(knob.max, Math.max(knob.min, base + amount * knob.span));
        changed.push([knob, base]);
        knob.set(knob.step ? Math.round(next) : next);
      }
      _renderCamEngineFrame(source, width, height, ctx, false, { ...profile,
        path: 'capture', resolution: 'max', now, outW: width, outH: height, audio });
    }
    return surface;
  } finally {
    for (const [knob, base] of changed) knob.set(base);
    performance.now = clock;
    Date.now = wall;
    Math.random = random;
  }
}

// ── ESTUDIO ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Con data-archivo-motor="estudio" el mismo documento presta TODAS las cámaras a ESTUDIO (estudio2/camaras.js), sobre una
// foto quieta o cuadro por cuadro. Los motores se cargan al pedirlos. Los mandos parten siempre de fábrica (un proyecto se
// ve igual en cualquier aparato): el proyecto guarda solo lo que se movió, con nombres que no dependen de su lugar.
const paraEstudio = window.frameElement?.dataset.archivoMotor === 'estudio';
// (ESCÁNER endereza páginas: no es un look. Los demás van todos)
const fuera = new Set(['ESCANER']);
// (en la cámara, GUSANO estampa un sello propio y la escena no se ve; sobre una foto, el sello es la foto)
const DE_FABRICA = { GUSANO: { fxGUSANOfigura: '1' } };
const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const contextoColor = () => { try { return (profile.family === 'DSI' || _getCamEditMode()) && _getCamPaletteContext() || null; } catch (_) { return null; } };
// (mandos de la cámara que sobre una foto no cambian nada: aquí no salen)
const MUDOS = [/^FILM\|.*\|POLVO$/, /^PRENSA\|(CMYK|DIARIO)\|TINTAS$/, /^PRENSA\|DIARIO\|REGISTRO$/, /^PRENSA\|MIA\|/, /^COMIC\|BOCETO\|SOMBRA$/, /^OSCAM\|.*\|(SENSIBILIDAD|PERSISTENCIA)$/, /^CONSOLA\|AUTOCINEMA\|(GIRO|CÁMARA)$/, /^BRASA\|.*\|MARCO$/];
const lentas = new Map();   // (las opciones con nombre de cada raya corta: se leen una vez)
function familias() {
  return Object.entries(CAM_FAMILIES).filter(([id]) => !fuera.has(id)).map(([id, entry]) => ({ id,
    nombre: entry.displayLabel || entry.label, grupo: entry.grupo || 'digital',
    variantes: id === 'CLON' ? [] : entry.variants.map(v => ({ id: v.id, nombre: v.label, dice: v.hint || '' })) }));
}
const trae = family => _flipEnsure(_flipCameraAssets[family] || []);
const numero = t => /^[+\-−]?[\d.,]+\s*%?$/.test(t);
function mandos() {
  const lista = [];
  for (const e of items()) {
    if (e.key === 'paleta' || MUDOS.some(q => q.test(profile.family + '|' + profile.variant + '|' + e.label))) continue;
    if (profile.family === 'GUSANO' && /CURVA|PASO/.test(e.label) && byId('fxGUSANOfigura')?.value === '1') continue;   // (son del sello propio)
    if (e.kind === 'options') { lista.push({ ...e, id: 'b:' + e.label, value: e.options.find(o => o.value === e.value)?.label, options: e.options.map(o => ({ value: o.label, label: o.label, boton: o.value })) }); continue; }
    const m = { ...e, id: e.key };
    const n = e.kind === 'range' ? Math.round((e.max - e.min) / (+e.step || 1)) + 1 : 0;
    if (n > 1 && n <= 8) {   // una raya de pocas paradas con nombre (TRAMA: BAYER, PUNTOS…) se ofrece por su nombre
      const llave = profile.family + profile.variant + e.key;
      if (!lentas.has(llave)) {
        const nombres = Array.from({ length: n }, (_, i) => { const value = String(+e.min + i * (+e.step || 1)); return { value, label: String(change(e.key, value)) }; });
        change(e.key, e.value);
        lentas.set(llave, nombres.every(o => numero(o.label)) || new Set(nombres.map(o => o.label)).size < n ? null : nombres);
      }
      if (lentas.get(llave)) { m.kind = 'options'; m.options = lentas.get(llave); }
    }
    lista.push(m);
  }
  const ctxo = contextoColor();
  if (ctxo) {
    const pals = _getPaletteList(ctxo), puesta = _getPaletteCustom(ctxo) || pals[_getPaletteIndex(ctxo)] || pals[0];
    lista.unshift({ id: 'color', kind: 'color', label: 'COLORES', value: pack(puesta), section: 'Color',
      options: pals.map((p, k) => ({ value: pack(p), label: p.name || `Colores ${k + 1}`, colores: tintas(p) })), campos: campos(ctxo, puesta) });
  }
  return lista;
}
const claves = p => ['ink', 'paper', ...Object.keys(p).filter(k => !['ink', 'paper', 'name'].includes(k) && Array.isArray(p[k]) && p[k].length === 3)];
const tintas = p => claves(p).map(k => hex(p[k]));
const pack = p => tintas(p).join('');
function campos(ctxo, p) {
  const r = _getPaletteFieldLabels(ctxo), dice = { INK: 'TINTA', PAPER: 'PAPEL', CORE: 'NÚCLEO', ACCENT: 'ACENTO' };
  return claves(p).map((k, i) => { const t = r[k] || k.toUpperCase(); return { nombre: dice[t] || t, color: tintas(p)[i] }; });
}
function ponColor(value) {
  const ctxo = contextoColor(), pals = ctxo && _getPaletteList(ctxo);
  if (!ctxo) return;
  const i = pals.findIndex(p => pack(p) === value);
  if (i >= 0) { _setPaletteCustom(ctxo, null); _setPaletteIndex(ctxo, i); return; }
  const colores = String(value).match(/#[0-9a-f]{6}/gi) || [], p = { name: 'LIBRE' };
  claves(pals[0]).forEach((k, n) => { p[k] = colores[n] ? rgb(colores[n]) : pals[0][k]; });
  _setPaletteCustom(ctxo, p);
}
function mover(e, v) {
  if (e.id === 'color') ponColor(v);
  else if (e.id.startsWith('b:')) { const o = e.options.find(x => x.value === v); if (o) change('botones-' + o.boton, o.boton); }
  else change(e.key, String(v));
}
// LA GRÁFICA. Cada cámara abre la suya y el navegador solo deja unas cuantas a la vez: aquí viven las cuatro últimas (el
// barrido de la cámara va por reloj, y en este documento el reloj es el del archivo).
const vivas = [];
function turno() {
  const r = _getCamEngineProfile(profile.family, profile.variant).renderer, i = vivas.indexOf(r);
  if (i >= 0) vivas.splice(i, 1);
  vivas.push(r);
  while (vivas.length > 4) { const set = _camLayerSets[vivas.shift()]; if (set && !set.parked) _parkCamLayers(set); }
}
const fabrica = new Map();
let puesta = '', movidos = null;
function pon(family, variant, valores) {
  profile = { family, variant };
  _setCamFamily(family, variant);
  for (const e of mandos()) { const v = valores[e.id]; if (v != null && String(v) !== String(e.value)) mover(e, v); }
}
function elige(family, variant, m = {}) {
  const entry = CAM_FAMILIES[family];
  if (!entry || !entry.variants.some(v => v.id === variant)) return false;
  const clave = family + '|' + variant, toda = clave + JSON.stringify(m);
  if (puesta === toda) return true;
  // (la de antes regresa a fábrica: hay mandos que comparten las variantes de una misma cámara)
  if (movidos) { pon(movidos.family, movidos.variant, fabrica.get(movidos.family + '|' + movidos.variant)); movidos = null; }
  if (!fabrica.has(clave)) { pon(family, variant, {}); fabrica.set(clave, { ...Object.fromEntries(mandos().map(e => [e.id, e.value])) }); }
  const base = { ...fabrica.get(clave), ...DE_FABRICA[family] };
  pon(family, variant, { ...base, ...m });
  if (Object.keys(m).length || DE_FABRICA[family]) movidos = { family, variant };
  puesta = toda;
  turno();
  return true;
}
// Lo que cada mando trae de fábrica en la cámara puesta (para regresarlo).
const deFabrica = () => ({ ...fabrica.get(profile.family + '|' + profile.variant), ...DE_FABRICA[profile.family] });

// LA PERSONA. Hay looks que separan a la persona del fondo. El detector es el de siempre, pero aquí nadie espera: se dibuja
// sin recorte y, cuando la máscara llega, se avisa para dibujar otra vez.
let detector = null;
let mascara = null, pedida = false, avisar = null, buscando = false;
// (la misma imagen a otro tamaño —la ficha, la vista, lo que sale— usa la misma máscara: se reconoce por su miniatura)
const vistas = [], medio = document.createElement('canvas'), chico = document.createElement('canvas');
medio.width = medio.height = 96; chico.width = chico.height = 24;
function huella(img) {
  const y = medio.getContext('2d'), x = chico.getContext('2d', { willReadFrequently: true });
  y.imageSmoothingQuality = x.imageSmoothingQuality = 'high'; y.globalCompositeOperation = x.globalCompositeOperation = 'copy';
  y.drawImage(img, 0, 0, 96, 96); x.drawImage(medio, 0, 0, 24, 24);
  return { d: x.getImageData(0, 0, 24, 24).data, a: img.width / img.height };
}
function vista(h) {
  return vistas.find(v => {
    if (Math.abs(v.h.a / h.a - 1) > .02) return false;
    let n = 0; for (let i = 0; i < h.d.length; i++) n += Math.abs(h.d[i] - v.h.d[i]);
    return n / h.d.length < 2.5;
  });
}
// ¿Hay alguien? Un recorte vacío no sirve de figura: sin nadie, la cámara se guía por la luz, como cuando no hay detector.
function alguien(m) {
  if (!m?.data) return false;
  const uno = m.data instanceof Uint8Array || m.data instanceof Uint8ClampedArray ? 127 : .5;
  let n = 0; for (let i = 0; i < m.data.length; i += 7) if (m.data[i] > uno) n++;
  return n * 7 > m.data.length * .004;
}
async function busca(clave, img, w, h) {
  if (buscando) return;
  buscando = true;
  const copia = document.createElement('canvas'), k = Math.min(1, 512 / Math.max(w, h));
  copia.width = Math.max(1, Math.round(w * k)); copia.height = Math.max(1, Math.round(h * k));
  copia.getContext('2d').drawImage(img, 0, 0, copia.width, copia.height);
  const espera = ms => new Promise(ok => setTimeout(ok, ms)), hasta = Date.now() + 40000;
  let m = null, desde = null;
  try {
    detector.start();
    while (Date.now() < hasta && detector.status().phase !== 'failed') {
      if (desde == null && detector.push(copia, 0, 0, copia.width, copia.height, false, { faces: true })) desde = detector.status().seq;
      const v = detector.latest(5000);
      if (desde != null && v && v.seq > desde) { m = v; if (v.faces || detector.status().faces !== 'loading') break; desde = null; }
      await espera(40);
    }
  } catch (_) {}
  if (vistas.length > 8) vistas.shift();
  const hay = alguien(m);
  if (m || detector.status().phase === 'failed') vistas.push({ h: clave, m: hay ? m : null });
  buscando = false;
  for (const ok of enEspera.splice(0)) ok();
  if (m) avisar?.();   // (también sin nadie: otra imagen pudo quedarse esperando su turno)
}
const enEspera = [], quieta = () => buscando ? new Promise(ok => enEspera.push(ok)) : Promise.resolve();

// UNA IMAGEN QUIETA. Las cámaras con memoria (estelas, químicas, fósforo) se corren unos cuadros antes, como si el visor
// llevara un momento viéndola; con `rapida` (mientras se arrastra un mando) va un solo cuadro.
const MEMORIA = { VFD: 14, OSCAM: 6, CASKIA: 8, CONSOLA: 14, GUSANO: 14, ESPECTRO: 4, BRASA: 6, MATRIZ: 3, TESELA: 3, CHISPA: 3, AUTO03: 4, CLON: 2 };
const cuadros = () => profile.variant === 'REAC' ? 90 : profile.variant === 'PIXEL' ? 1 : MEMORIA[profile.family] || 1;
const CON_HUECO = new Set(['CONSOLA', 'VFD']);
const pidenPersona = new Set();
let hilo = '';
function revela(img, w, h, semilla = 1, { rapida = false, sello = 0 } = {}) {
  hilo = '';
  const cual = profile.family + '|' + profile.variant;
  // (en FILM el grano sale del reloj: aquí, de la semilla de la pieza, el mismo que sin mover ningún mando)
  const t0 = profile.family === 'FILM' ? ((semilla % 211 + 211) % 211 + .5) * 1000 / 24 : 10000, n = rapida ? 1 : cuadros();
  let clave = pidenPersona.has(cual) ? huella(img) : null, out;
  const corre = () => {
    prepare(w, h, semilla);
    // (siempre desde el mismo instante y sin rastro de la imagen anterior: la misma pieza da el mismo dibujo. Las que
    //  guardan su memoria por dentro la sueltan al ver un hueco en el reloj)
    for (const m of [window.flipChispa, window.flipEspectro, window.flipBrasa, window.flipConsola, window.flipReaccion]) m?.reinicia();
    if (CON_HUECO.has(profile.family)) paint(img, w, h, 1000, null, sello);
    mascara = clave && vista(clave)?.m || null; pedida = false;
    for (let i = 0; i < n; i++) out = paint(img, w, h, t0 + i * 33.4, null, sello);
  };
  corre();
  if (pedida) {
    pidenPersona.add(cual);
    if (!clave) { clave = huella(img); if (vista(clave)?.m) corre(); }
    if (!vista(clave)) busca(clave, img, w, h);
  }
  return out;
}
// CUADRO A CUADRO (un video de fondo o una pieza que se mueve): sigue la memoria de la cámara mientras no cambie nada.
function cuadro(img, w, h, semilla, ms, quien, sello = 0) {
  const clave = quien + '|' + puesta + '|' + w + 'x' + h;
  if (hilo !== clave) { prepare(w, h, semilla); hilo = clave; }
  if (pidenPersona.has(profile.family + '|' + profile.variant)) { detector.start(); detector.push(img, 0, 0, w, h, false, { faces: true }); const m = detector.latest(1500); mascara = alguien(m) ? m : null; }
  pedida = false;
  const out = paint(img, w, h, ms, null, sello);
  if (pedida) pidenPersona.add(profile.family + '|' + profile.variant);
  return out;
}
// FILM: las tablas de la película con los mandos puestos se calculan en su hilo.
const lista = () => profile.family === 'FILM' ? flipFilm.ready(profile.variant) : Promise.resolve(true);

// El documento del archivo no enciende el visor y no tiene precarga en reposo.
// La API síncrona de cuadros se publica cuando sus motores ya están disponibles.
await _flipEnsure(paraEstudio ? ['silhouette.js'] : [...new Set(['silhouette.js', ...Array.from(archiveFamilies.keys()).flatMap(family => _flipCameraAssets[family] || [])])]);
// El archivo nunca usa la máscara de una cámara viva ni inicia el detector.
if (!paraEstudio) flipSilhouette.use(() => null);
else detector = { ...flipSilhouette };
if (paraEstudio) Object.assign(flipSilhouette, {
  start() { pedida = true; }, push: () => false, retry() {},
  latest: () => mascara && { ...mascara, at: performance.now() },
  status: () => ({ ...detector.status(), phase: mascara ? 'ready' : detector.status().phase }),
});
window.flipArchivoMotor = { familyList, choose, items, change, prepare, paint,
  close: () => { film?.close(); film = null; },
  setup: () => ({ family: camFamily, variant: camVariant }),
  ...(paraEstudio ? { familias, trae, elige, mandos, deFabrica, revela, cuadro, cuadros, lista, quieta, alRecortar(fn) { avisar = fn; },
    presta: look => flipClon.presta(look) } : null),
};
