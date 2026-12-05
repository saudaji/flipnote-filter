// FLIP · FAVORITOS (gestos, v136): las cámaras que uno quiere a la mano y varios looks de un mismo momento.
//
//   · La ESTRELLA, al principio de la tira, marca o desmarca lo que está puesto: la cámara con su variante y
//     sus ajustes (los mandos de su página de AJUSTES y su paleta). En CLON la estrella ES la del look (la de
//     su galería, `flipClon.fav`): una estrella, un significado; un look con estrella en su galería sale aquí
//     solo, y quitársela allí lo quita de aquí. (Las texturas guardan su estrella en su galería; no son una
//     cámara y no van en esta tira: un look de CLON que lleva textura sí, con ella.)
//   · La TIRA, de pie en el riel derecho del marco (v137: nada encima de la imagen; gestos.js la coloca): la
//     estrella, una miniatura por favorito (tocarla salta directo; si son muchas se desliza en vertical) y VARIOS.
//     Deslizar el visor (gestos.js) pasa al siguiente / anterior; sin favoritos, recorre las variantes de la
//     cámara puesta.
//   · VARIOS (la tecla de dos cuadros, con dos o más favoritos): se eligen varios en la tira (o se mantiene
//     pulsada una miniatura) y el disparador toma UN cuadro y lo guarda revelado con cada elegido: N fotos del
//     mismo instante, sin pasos en medio. Sale la toma del sensor si alguna lo pide (FILM, CLON…) y si no, el
//     cuadro de vídeo, el mismo para todos. Las que no pueden revelar un cuadro ya tomado (ESCÁNER: su disparador
//     guarda texturas; AUTO 03 NOCHE, que suma varios cuadros; CASKIA de memoria sin su gráfica) no se dejan elegir.
//   · Todo se guarda en el aparato (`flip.favoritos`); nada se borra solo: un favorito cuyo look ya no está se
//     esconde y vuelve si el look vuelve (DESHACER de CLON).
//
//   flipFavoritos.lista() · visibles() · actual() · marcar(on?) · ir(id) · paso(±1) → nombre · varios(on?)
//   · elige(id, on?) · elegidos() · elegible(fav) · rafaga() → Promise<n fotos> · nombre(fav) · estado()
(() => {
  'use strict';
  const shell = window.flipShell;
  if (!shell) return;
  const $ = id => document.getElementById(id);
  const KEY = 'flip.favoritos';
  const PANES = ['dsiEditPanel', 'dlpEditPanel', 'oscamEditPanel', 'caskiaEditPanel', 'auto03EditPanel', 'stampEditPanel', 'pressEditPanel', 'filmEditPanel', 'fxEditPanel'];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tap = (kind, x) => { try { if (window.flipFeel) flipFeel.tap(kind, 'down', x); } catch (_) {} };

  // ── Almacén ─────────────────────────────────────────────────────────────────
  const S = { favs: [], sel: [], varios: false, busy: false, ultima: null, clon: [] };
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && Array.isArray(d.favs)) { S.favs = d.favs.filter(f => f && f.id && f.family); S.sel = Array.isArray(d.sel) ? d.sel.filter(id => S.favs.some(f => f.id === id)) : []; } } catch (_) {}
  // Los favoritos anteriores arrancan con los mandos de copia y óptica en cero.
  for (const f of S.favs) if (f.family === 'FILM' && f.ajustes) {
    f.ajustes.r = { filmCyan: '0', filmMagenta: '0', filmYellow: '0', filmCopy: '0', filmResplandor: '0', filmDifusion: '0', ...f.ajustes.r };
  }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ v: 1, favs: S.favs, sel: S.sel })); } catch (_) {} };
  const nuevoId = () => { let n = 1; const used = new Set(S.favs.map(f => f.id)); while (used.has('f' + n)) n++; return 'f' + n; };

  const cfgOf = fam => (typeof CAM_FAMILIES !== 'undefined' && CAM_FAMILIES[fam]) || null;
  const existe = f => { const c = cfgOf(f.family); return !!c && (c.variants || []).some(v => v.id === f.variant) && !(f.family === 'CLON' && f.variant === 'NUEVO'); };
  const visibles = () => S.favs.filter(existe);
  const mismo = (f, fam, v) => f.family === fam && f.variant === v;
  const actual = () => (document.body.dataset.look || document.body.classList.contains('portal-mode')) ? null : S.favs.find(f => mismo(f, camFamily, camVariant)) || null;
  const marcable = () => typeof camFamily !== 'undefined' && !document.body.dataset.look && !document.body.classList.contains('portal-mode') && !(camFamily === 'CLON' && (!clonLook(camVariant)));
  function nombre(f) {
    if (!f) return '';
    const c = cfgOf(f.family); if (!c) return f.family;
    const v = (c.variants || []).find(x => x.id === f.variant), vl = v ? v.label : f.variant;
    if (c.soloVariante || c.porVariante) return vl;
    const many = (c.variants || []).filter(x => !x.oculta).length > 1;
    return (c.displayLabel || c.label) + (many ? ' · ' + vl : '');
  }
  // Los looks de CLON (una copia ligera: id, nombre, estrella, miniatura y paleta), al día cuando hace falta.
  function clonLooks(fresh) {
    if (fresh || !S.clonAt) {
      S.clonAt = performance.now();
      try { S.clon = window.flipClon && flipClon.looks ? flipClon.looks().map(l => ({ id: l.id, name: l.name, fav: !!l.fav, thumb: l.thumb || '', palette: l.palette || [] })) : []; } catch (_) { S.clon = []; }
    }
    return S.clon;
  }
  const clonLook = id => clonLooks().find(l => l.id === id) || (performance.now() - S.clonAt > 400 ? clonLooks(true).find(l => l.id === id) || null : null);
  const ink = p => Array.isArray(p) ? 'rgb(' + p.slice(0, 3).map(n => Math.round(n)).join(',') + ')' : String(p);
  function miniatura(f) {
    if (f.family === 'CLON') {
      const l = clonLook(f.variant);
      if (l && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(l.thumb)) return 'background-image:url(' + l.thumb + ')';
      if (l && l.palette.length) return 'background:linear-gradient(135deg,' + l.palette.map(ink).join(',') + ')';
    }
    const c = cfgOf(f.family) || {};
    return "background-image:url('./body/look-" + f.family + (c.porVariante ? '-' + f.variant : '') + ".webp')";
  }
  // La etiqueta corta de la variante (solo donde la miniatura es la misma para todas las variantes).
  function etiqueta(f) {
    const c = cfgOf(f.family);
    if (!c || c.porVariante || f.family === 'CLON') return '';
    const vs = (c.variants || []).filter(x => !x.oculta);
    if (vs.length < 2) return '';
    const v = vs.find(x => x.id === f.variant);
    return v ? String(v.label).slice(0, 5) : '';
  }

  // ── Los ajustes de una cámara: los mandos de su página y su paleta ─────────
  // Se leen y se ponen como lo hace una persona: el valor del deslizador con su evento, o un toque en la
  // tecla de la opción. Así cada mando sigue haciendo lo suyo (su variable, su perilla, su guardado).
  const visible = el => !!el && el.style.display === 'block';
  function selDe(btn, pane) {
    for (const a of btn.attributes) if (/^data-/.test(a.name) && a.name !== 'data-feel') return '#' + pane + ' [' + a.name + '="' + String(a.value).replace(/"/g, '\\"') + '"]';
    return btn.id ? '#' + btn.id : '';
  }
  function leerAjustes() {
    const out = { r: {}, b: [], pal: null };
    for (const id of PANES) {
      const pane = $(id);
      if (!visible(pane)) continue;
      pane.querySelectorAll('input[type="range"][id]').forEach(i => { out.r[i.id] = i.value; });
      pane.querySelectorAll('input[type="checkbox"][id]').forEach(i => { out.r[i.id] = i.checked ? '1' : '0'; });
      pane.querySelectorAll('button.active, button[aria-pressed="true"]').forEach(b => { if (b.closest('.cs-bank, .cs-toggle')) return; const s = selDe(b, id); if (s) out.b.push(s); });
    }
    const tabs = $('palColorTabs'), sw = $('palSwatches');
    // (v137: la paleta se elige también en el riel de COLOR, con AJUSTES cerrado: cuenta si la cámara tiene colores)
    if (tabs && sw && (tabs.offsetParent || (window.flipColores && flipColores.quiere())) && !document.body.classList.contains('pal-free-mode')) { const k = [...sw.querySelectorAll('.pal-swatch')].findIndex(b => b.classList.contains('active')); if (k >= 0) out.pal = k; }
    return out;
  }
  // Pone unos ajustes y devuelve los que había (para volver a ellos).
  function ponerAjustes(a) {
    if (!a) return null;
    const prev = { r: {}, b: [], pal: null };
    for (const [id, value] of Object.entries(a.r || {})) {
      const i = $(id);
      if (!i) continue;
      if (i.type === 'checkbox') { const want = value === '1'; prev.r[id] = i.checked ? '1' : '0'; if (i.checked !== want) { i.checked = want; i.dispatchEvent(new Event('change', { bubbles: true })); } continue; }
      prev.r[id] = i.value;
      if (String(i.value) !== String(value)) { i.value = value; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }
    }
    for (const s of a.b || []) {
      let b = null; try { b = document.querySelector(s); } catch (_) {}
      if (!b || b.classList.contains('active') || b.getAttribute('aria-pressed') === 'true') continue;
      // (lo que estaba puesto en ese grupo, para volver)
      const group = b.parentElement ? [...b.parentElement.querySelectorAll('button')] : [];
      const was = group.find(x => x.classList.contains('active') || x.getAttribute('aria-pressed') === 'true');
      if (was) { const pane = (was.closest('[id$="EditPanel"]') || {}).id; const ws = pane ? selDe(was, pane) : ''; if (ws) prev.b.push(ws); }
      b.click();
    }
    const sw = $('palSwatches');
    if (a.pal != null && sw) { const list = [...sw.querySelectorAll('.pal-swatch')]; const k = list.findIndex(b => b.classList.contains('active')); if (list[a.pal] && k !== a.pal) { prev.pal = k; list[a.pal].click(); } }
    return prev;
  }

  // ── Marcar, ir, pasar ───────────────────────────────────────────────────────
  function marcar(on) {
    if (!marcable()) return null;
    const cur = actual(), want = on == null ? !cur : !!on;
    if (camFamily === 'CLON') {
      // la estrella del look: la misma de su galería
      try { flipClon.fav(camVariant, want); } catch (_) {}
      clonLooks(true);
    }
    if (want && !cur) S.favs.push({ id: nuevoId(), family: camFamily, variant: camVariant, ajustes: leerAjustes(), at: Date.now() });
    else if (want && cur) cur.ajustes = leerAjustes();
    else if (!want && cur) { S.favs = S.favs.filter(f => f !== cur); S.sel = S.sel.filter(id => id !== cur.id); }
    save(); paint();
    return want;
  }
  // El favorito que se deja se lleva cómo quedó (si se movió un mando mientras estaba puesto).
  function recuerda() { const cur = actual(); if (cur && cur.family !== 'CLON') { cur.ajustes = leerAjustes(); save(); } }
  function poner(f) {
    if (!f || !existe(f)) return false;
    recuerda();
    if (f.family === 'CLON' && window.flipClon && flipClon.use) flipClon.use(f.variant);
    else {
      if (f.family !== camFamily) _setCamFamily(f.family);
      if (camVariant !== f.variant) { camVariant = f.variant; _applyCamState(); saveSettings(); }
    }
    if (f.family !== 'CLON') ponerAjustes(f.ajustes);
    S.ultima = f.id;
    paint();
    globalThis.flipTelemetria?.elegida();
    return true;
  }
  function ir(id) { return poner(S.favs.find(f => f.id === id)); }
  // Paso: siguiente / anterior favorito; sin favoritos, la variante siguiente de la cámara puesta.
  function paso(dir) {
    const list = visibles();
    if (list.length) {
      const cur = actual();
      let i = cur ? list.indexOf(cur) : (dir > 0 ? -1 : 0);
      if (i < 0 && !cur && S.ultima) { const k = list.findIndex(f => f.id === S.ultima); if (k >= 0) i = dir > 0 ? k : k + 1; }
      const next = list[((i + dir) % list.length + list.length) % list.length];
      if (next === cur) return '';
      poner(next);
      return nombre(next);
    }
    if (typeof camFamily === 'undefined' || document.body.dataset.look) return '';
    const c = _getCamFamilyConfig(), vs = c.porVariante ? c.variants : (c.variants || []).filter(v => !v.oculta);
    if (vs.length < 2) return '';
    const i = vs.findIndex(v => v.id === camVariant), next = vs[((i + dir) % vs.length + vs.length) % vs.length];
    if (camFamily === 'CLON' && window.flipClon) flipClon.use(next.id);
    else { camVariant = next.id; _applyCamState(); saveSettings(); }
    paint();
    globalThis.flipTelemetria?.elegida();
    return nombre({ family: camFamily, variant: next.id });
  }

  // ── CLON: su estrella y la de aquí son la misma ──────────────────────────────
  function concilia() {
    if (!window.flipClon) return;
    const looks = clonLooks(true);
    let changed = false;
    for (const l of looks) if (l.fav && !S.favs.some(f => mismo(f, 'CLON', l.id))) { S.favs.push({ id: nuevoId(), family: 'CLON', variant: l.id, ajustes: null, at: Date.now() }); changed = true; }
    for (const f of S.favs.slice()) {
      if (f.family !== 'CLON') continue;
      const l = looks.find(x => x.id === f.variant);
      if (l && !l.fav) { S.favs = S.favs.filter(x => x !== f); S.sel = S.sel.filter(id => id !== f.id); changed = true; }   // (se la quitaron en su galería)
    }
    if (changed) save();
    paint();
  }

  // ── VARIOS: elegir para la ráfaga ───────────────────────────────────────────
  // (medido revelando un cuadro fijo con cada cámara sin estar puesta frente a su foto de siempre, borradores/
  //  elegibles.cjs: todas iguales salvo ESCÁNER —su disparador guarda texturas—; AUTO 03 NOCHE sale igual que su
  //  cuadro, pero su foto de verdad suma varios cuadros con la ganancia del visor; CASKIA de memoria solo con su
  //  gráfica, que la pinta sin estado: sin ella, la foto copia el visor de la cámara puesta)
  const caskiaGpu = () => { try { return !!(window.flipCaskia && !flipCaskia.off && flipCaskia.state().ready); } catch (_) { return false; } };
  const NO_RAFAGA = f => f.family === 'ESCANER' || (f.family === 'AUTO03' && f.variant === 'NIGHT') || (f.family === 'CASKIA' && f.variant !== 'STD' && !caskiaGpu());
  const elegible = f => !!f && existe(f) && !NO_RAFAGA(f);
  const elegidos = () => S.sel.map(id => S.favs.find(f => f.id === id)).filter(elegible);
  function varios(on) {
    const want = on == null ? !S.varios : !!on;
    if (want && visibles().filter(elegible).length < 1) return S.varios;
    S.varios = want;
    // al encender sin nada elegido: el que está puesto, si se puede
    if (want && !elegidos().length) { const cur = actual(); if (elegible(cur)) { S.sel = [cur.id]; save(); } }
    paint();
    return S.varios;
  }
  function elige(id, on) {
    const f = S.favs.find(x => x.id === id);
    if (!elegible(f)) return false;
    const has = S.sel.includes(id), want = on == null ? !has : !!on;
    if (want && !has) S.sel.push(id); else if (!want && has) S.sel = S.sel.filter(x => x !== id);
    save(); paint();
    return want;
  }
  const armada = () => S.varios && elegidos().length > 0 && typeof camMode !== 'undefined' && camMode === 'foto' && typeof activeTab !== 'undefined' && activeTab === 'cam' && !(window.flipPortal && flipPortal.active);

  // Revela un cuadro ya tomado con un favorito, como si esa cámara estuviera puesta: sus ajustes y, mientras
  // dura el revelado, la cámara puesta es la suya (hay motores que leen la paleta o el modo de la cámara
  // puesta, no del revelado: el DSi tomaba la paleta del VFD si el VFD estaba puesto). Todo vuelve después,
  // sin repintar nada de la pantalla. true si salió.
  function revela(f, base, ctx, width, height, resolution, now) {
    const keep = [camFamily, camVariant, typeof legacyMode !== 'undefined' ? legacyMode : false, typeof dolphinMode !== 'undefined' ? dolphinMode : false];
    const prev = f.family !== 'CLON' ? ponerAjustes(f.ajustes) : null;
    try {
      camFamily = f.family; camVariant = f.variant;
      if (typeof legacyMode !== 'undefined') legacyMode = f.family === 'DSI' && f.variant === 'LGCY';
      if (typeof dolphinMode !== 'undefined') dolphinMode = f.family === 'DLPHN';
      _renderCamEngineFrame(base.source, base.srcW, base.srcH, ctx, camMirror(), { path: 'capture', family: f.family, variant: f.variant, now, resolution, outW: width, outH: height, own: true });
      _renderCamStickerLayer(ctx, false);
      return true;
    } catch (error) { console.warn('ráfaga', f.family, String(error && error.message || error)); return false; }
    finally {
      camFamily = keep[0]; camVariant = keep[1];
      if (typeof legacyMode !== 'undefined') legacyMode = keep[2];
      if (typeof dolphinMode !== 'undefined') dolphinMode = keep[3];
      if (prev) ponerAjustes(prev);
    }
  }
  // La ráfaga: UN cuadro, revelado con cada elegido. Devuelve cuántas fotos guardó.
  async function rafaga() {
    const list = elegidos();
    if (!list.length || S.busy || (typeof _photoBusy !== 'undefined' && _photoBusy) || !vid.videoWidth) return 0;
    S.busy = true; _photoBusy = true;
    const shutter = $('deckShutter');
    if (shutter) shutter.classList.add('guarda');
    if (typeof flash !== 'undefined' && flash) { flash.classList.add('on'); setTimeout(() => flash.classList.remove('on'), 120); }
    if (window.flipPiel && flipPiel.wink) flipPiel.wink();
    const t0 = performance.now();
    let saved = 0;
    try {
      // el instante: el cuadro de vídeo, ya; y si alguno revela de la toma del sensor, la toma (para todos)
      const v = document.createElement('canvas'); v.width = vid.videoWidth; v.height = vid.videoHeight;
      v.getContext('2d').drawImage(vid, 0, 0, v.width, v.height);
      let base = { source: v, srcW: v.width, srcH: v.height }, from = 'video';
      const wantsStill = typeof SENSOR_STILL_FAMILIES !== 'undefined' && list.some(f => SENSOR_STILL_FAMILIES.has(f.family)) && typeof ImageCapture === 'function';
      if (wantsStill && typeof sensorStill === 'function') { try { const s = await sensorStill(); if (s) { base = s; from = 'sensor'; v.width = v.height = 0; } } catch (_) {} }
      const opts = { aspectRatio: _getCurrentAspectId(), resolution: flipAudioSettings.resolution, photo: true };
      const { width, height } = _getFlipRecordDimensions(display, opts);
      const stamp = typeof _flipTs === 'function' ? _flipTs() : String(Date.now());
      S.ultimaRafaga = { from, n: list.length, out: [width, height], fotos: [], ms: 0 };
      for (let i = 0; i < list.length; i++) {
        const f = list[i], c = document.createElement('canvas');
        c.width = width; c.height = height;
        const ctx = c.getContext('2d');
        const termina = globalThis.flipTelemetria?.toma(f.family,f.variant);
        if (!revela(f, base, ctx, width, height, opts.resolution, performance.now())) { c.width = c.height = 0; continue; }
        const blob = await _canvasToJpeg(c, width * height > 2500000 ? 0.95 : undefined);
        c.width = c.height = 0;
        if (!blob) continue;
        termina?.(blob,width,height);
        const slug = String(nombre(f)).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || f.family.toLowerCase();
        await saveBlob(blob, 'flip_cam_' + stamp + '_' + (i + 1) + '-' + slug + '.jpg');
        S.ultimaRafaga.fotos.push(f.family + ':' + f.variant);
        saved++;
        paintPulso(f.id);
        // (el navegador corta las descargas en ráfaga: un respiro entre una y otra)
        if (i < list.length - 1) await new Promise(r => setTimeout(r, 320));
      }
      if (typeof _resetCamEngineState === 'function') _resetCamEngineState('capture');
      if (base.source !== v && base.source.width) { base.source.width = base.source.height = 0; }
      v.width = v.height = 0;
      S.ultimaRafaga.ms = Math.round(performance.now() - t0);
    } finally {
      S.busy = false; _photoBusy = false;
      if (shutter) setTimeout(() => shutter.classList.remove('guarda'), 120);
    }
    return saved;
  }
  // El disparador, con VARIOS armado, dispara la ráfaga (antes que nadie: ni la foto suelta ni el GIF).
  addEventListener('click', event => {
    if (!event.target || !event.target.closest || !event.target.closest('#deckShutter') || !armada()) return;
    event.stopImmediatePropagation(); event.preventDefault();
    rafaga();
  }, true);

  // ── La tira ─────────────────────────────────────────────────────────────────
  const ICON_VARIOS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7.5" width="12" height="12" rx="2.2"/><path d="M8 4.5h10.5a2 2 0 0 1 2 2V17"/></svg>';
  const el = shell.el('div', { id: 'gesTira', class: 'ges-tira', role: 'toolbar', 'aria-orientation': 'vertical', 'aria-label': 'Favoritos' }, `
    <button class="ges-estrella" type="button" data-feel="switch" aria-pressed="false" aria-label="Favorito">★</button>
    <div class="ges-favs" role="listbox" aria-orientation="vertical" aria-label="Favoritos"></div>
    <button class="ges-varios" type="button" data-feel="switch" aria-pressed="false" aria-label="Varios looks de un mismo momento">${ICON_VARIOS}<em></em></button>`);
  const star = el.querySelector('.ges-estrella'), row = el.querySelector('.ges-favs'), multi = el.querySelector('.ges-varios');
  let firma = '', ultimaFichaCentrada;
  function paint() {
    const list = visibles(), cur = actual(), on = !!cur;
    star.classList.toggle('is-on', on);
    star.setAttribute('aria-pressed', String(on));
    star.disabled = !marcable();
    star.setAttribute('aria-label', on ? 'Quitar de favoritos: ' + nombre(cur) : 'Marcar como favorito');
    const sig = list.map(f => f.id + (f.family === 'CLON' ? ':' + ((clonLook(f.variant) || {}).thumb || '').length : '')).join(',');
    if (sig !== firma) {
      firma = sig;
      row.innerHTML = list.map(f => `<button class="ges-fav" type="button" role="option" data-fav="${esc(f.id)}" data-feel="slide" aria-label="${esc(nombre(f))}" title="${esc(nombre(f))}"><i style="${esc(miniatura(f))}"></i>${etiqueta(f) ? `<span>${esc(etiqueta(f))}</span>` : ''}<b></b></button>`).join('');
    }
    const sel = S.sel;
    row.querySelectorAll('.ges-fav').forEach(b => {
      const f = S.favs.find(x => x.id === b.dataset.fav), here = !!cur && cur.id === f.id, k = sel.indexOf(f.id);
      b.classList.toggle('is-on', here);
      b.setAttribute('aria-selected', String(here));
      b.classList.toggle('no-rafaga', S.varios && !elegible(f));
      b.classList.toggle('elegido', S.varios && k >= 0 && elegible(f));
      { const nb = b.querySelector('b'), t = S.varios && k >= 0 && elegible(f) ? String(elegidos().indexOf(f) + 1) : ''; if (nb.textContent !== t) nb.textContent = t; }
    });
    row.hidden = !list.length;
    const can = list.filter(elegible).length >= 2 || S.varios;
    multi.hidden = !can;
    multi.classList.toggle('is-on', S.varios);
    multi.setAttribute('aria-pressed', String(S.varios));
    { const em = multi.querySelector('em'), t = S.varios && elegidos().length ? String(elegidos().length) : ''; if (em.textContent !== t) em.textContent = t; }   // (solo si cambia: WebKit pierde el clic si el nodo cambia bajo el dedo)
    el.classList.toggle('varios', S.varios);
    // el disparador dice cuántas saldrán
    const shutter = $('deckShutter');
    if (shutter) {
      let badge = shutter.querySelector('.ges-rafaga');
      if (!badge) { badge = document.createElement('b'); badge.className = 'ges-rafaga'; badge.setAttribute('aria-hidden', 'true'); shutter.appendChild(badge); }
      const n = armada() ? elegidos().length : 0;
      badge.textContent = n ? '×' + n : '';
      badge.hidden = !n;
      document.body.classList.toggle('ges-rafaga-armada', !!n);
      if (n) shutter.setAttribute('aria-label', 'Tomar ' + n + ' fotos del mismo momento');
      else if (/ fotos del mismo momento$/.test(shutter.getAttribute('aria-label') || '')) shutter.setAttribute('aria-label', 'Tomar foto');
    }
    if (window.flipGestos && flipGestos.coloca) flipGestos.coloca();
    // la ficha que está puesta, a la vista (la tira va de pie: se desliza en vertical)
    const live = row.querySelector('.ges-fav.is-on');
    // Una selección múltiple puede estar varios puestos más allá de la cámara
    // activa. Respeta el desplazamiento del dedo durante los repintados.
    if (S.varios || live === ultimaFichaCentrada) return;
    ultimaFichaCentrada = live;
    if (live && row.scrollHeight > row.clientHeight + 1 && (live.offsetTop < row.scrollTop || live.offsetTop + live.offsetHeight > row.scrollTop + row.clientHeight)) row.scrollTop = live.offsetTop - 4;
    // (en la FRANJA de debajo de la imagen —4:3, 1:1, 16:9 en el teléfono— se desliza de lado)
    if (live && row.scrollWidth > row.clientWidth + 1 && (live.offsetLeft < row.scrollLeft || live.offsetLeft + live.offsetWidth > row.scrollLeft + row.clientWidth)) row.scrollLeft = live.offsetLeft - 4;
  }
  function paintPulso(id) { const b = row.querySelector('[data-fav="' + id + '"]'); if (b) { b.classList.remove('pulso'); void b.offsetWidth; b.classList.add('pulso'); } }

  star.addEventListener('click', event => { const on = marcar(); if (on != null) { tap(on ? 'lookSeat' : 'soft', event.clientX); if (on) { star.classList.remove('sella'); void star.offsetWidth; star.classList.add('sella'); } } });
  multi.addEventListener('click', () => varios());
  // Tocar una miniatura salta a ella; con VARIOS la elige o la suelta. Mantenerla pulsada la elige (y enciende VARIOS).
  let hold = null;
  row.addEventListener('pointerdown', event => {
    const b = event.target.closest('.ges-fav');
    if (!b) return;
    clearTimeout(hold && hold.t);
    hold = { id: b.dataset.fav, x: event.clientX, y: event.clientY, done: false, t: setTimeout(() => {
      if (!hold) return;
      hold.done = true;
      const f = S.favs.find(x => x.id === hold.id);
      if (!elegible(f)) return;
      if (!S.varios) { S.varios = true; if (!S.sel.includes(f.id)) S.sel.push(f.id); save(); paint(); } else elige(f.id);
      tap('switch', event.clientX);
    }, 480) };
  });
  const suelta = () => { if (hold) clearTimeout(hold.t); };
  row.addEventListener('pointermove', event => { if (hold && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > 10) { clearTimeout(hold.t); } });
  row.addEventListener('pointerup', suelta); row.addEventListener('pointercancel', () => { suelta(); hold = null; });
  row.addEventListener('contextmenu', event => event.preventDefault());
  row.addEventListener('click', event => {
    const b = event.target.closest('.ges-fav');
    if (!b) return;
    if (hold && hold.done && hold.id === b.dataset.fav) { hold = null; return; }   // (el toque largo ya hizo lo suyo)
    hold = null;
    if (S.varios) { elige(b.dataset.fav); return; }
    const f = S.favs.find(x => x.id === b.dataset.fav);
    if (poner(f) && window.flipGestos && flipGestos.dice) flipGestos.dice(nombre(f));
  });

  // Se repinta cuando cambia la cámara, la variante, el modo o la piel; y al cerrar la galería de CLON.
  let pend = false;
  const luego = () => { if (pend) return; pend = true; queueMicrotask(() => { pend = false; paint(); }); };
  for (const id of ['deckLooks', 'deckVariants']) { const node = $(id); if (node) new MutationObserver(luego).observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); }
  new MutationObserver(luego).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-tab', 'data-piel', 'data-look'] });
  const vigilaClon = () => { const g = $('clonGaleria'); if (!g || g.__ges) return; g.__ges = true; new MutationObserver(() => { if (g.hidden) concilia(); else clonLooks(true); }).observe(g, { attributes: true, attributeFilter: ['hidden'] }); };
  const arranca = () => { vigilaClon(); concilia(); };
  if (document.readyState === 'complete') setTimeout(arranca, 0); else addEventListener('load', () => setTimeout(arranca, 0));
  // (la galería de CLON se arma al usarla por primera vez)
  new MutationObserver(() => { if ($('clonGaleria')) vigilaClon(); }).observe(document.body, { childList: true });

  window.flipFavoritos = {
    el, paint, lista: () => S.favs.map(f => ({ ...f, visible: existe(f), nombre: nombre(f) })), visibles: () => visibles().map(f => ({ ...f, nombre: nombre(f) })),
    actual: () => { const c = actual(); return c ? { ...c, nombre: nombre(c) } : null; },
    marcar, ir, paso, varios, elige, elegible: f => elegible(typeof f === 'string' ? S.favs.find(x => x.id === f) : f), elegidos: () => elegidos().map(f => f.id), armada, rafaga, nombre: f => nombre(f || actual()), concilia,
    leerAjustes, ponerAjustes, _revela: revela,
    estado: () => ({ favs: S.favs.length, visibles: visibles().length, varios: S.varios, sel: S.sel.slice(), elegidos: elegidos().map(f => f.id), busy: S.busy, ultimaRafaga: S.ultimaRafaga ? { ...S.ultimaRafaga } : null }),
  };
  paint();
})();
