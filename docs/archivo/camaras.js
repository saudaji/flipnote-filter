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

// El documento del archivo no enciende el visor y no tiene precarga en reposo.
// La API síncrona de cuadros se publica cuando sus motores ya están disponibles.
await _flipEnsure([...new Set(['silhouette.js', ...Array.from(archiveFamilies.keys()).flatMap(family => _flipCameraAssets[family] || [])])]);
// El archivo nunca usa la máscara de una cámara viva ni inicia el detector.
flipSilhouette.use(() => null);
window.flipArchivoMotor = { familyList, choose, items, change, prepare, paint,
  close: () => { film?.close(); film = null; },
  setup: () => ({ family: camFamily, variant: camVariant }),
};
