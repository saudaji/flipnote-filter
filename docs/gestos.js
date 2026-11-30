// FLIP · GESTOS del visor de CÁMARA (v136): zoom con dos dedos, cuadro a un toque, deslizar entre favoritos
// y el sonido de las teclas a la vista.
//
//   · ZOOM: dos dedos sobre el visor acercan y alejan, sin saltos; el punto entre los dedos se queda bajo
//     los dedos mientras el zoom es recorte (digital). Con zoom del sensor (`getCapabilities().zoom`) se usa
//     el sensor hasta su tope y después recorte; sin él, recorte hasta 8×. Topes con rebote elástico. El
//     factor sale un instante arriba del visor y se va solo. Dos toques alternan 1× y 2× (desde cualquier
//     zoom, dos toques vuelven a 1×). En computadora: la rueda o el pellizco del panel táctil.
//     El recorte se hace en la FUENTE de la cámara, antes del motor (se envuelve `_renderCamEngineFrame`): el
//     visor, la foto (también la toma del sensor, que ya viene al encuadre del vídeo) y el video salen
//     igual. A 1× no se toca nada: la imagen es la de siempre punto por punto.
//   · Un dedo hace lo de siempre en cada cámara (pegatinas, la lámina de PÍXEL FINO…): lo que otro toma
//     no llega aquí. Un dedo libre que se desliza de lado pasa de favorito (favoritos.js); dos dedos son
//     del zoom (si había un trazo de PÍXEL FINO a medias, se deshace: `flipPixel.cancelaMano`).
//   · CUADRO: una ficha arriba a la izquierda del visor dice la proporción puesta y un toque pasa a la
//     siguiente (4:3 → 9:16 → 1:1 → 16:9). Va por `applyCamAspect`, como el mando de AJUSTES y el del engrane,
//     que quedan sincronizados. Grabando no sale (no se puede cambiar el cuadro a media toma).
//   · SONIDO de las teclas: una tecla con su altavoz en la barra de arriba (junto al engrane) lo apaga y lo
//     enciende; es la misma preferencia de feel.js (`flipFeel.set({sound})`) y las pastillas del panel siguen
//     al día. No es el AUDIO de la grabación (el micrófono de la barra).
//   · Teclado (computadora): ← → favorito anterior / siguiente, F cuadro siguiente, M sonido de las teclas.
//
//   flipGestos.zoom(z?, {x,y}?) · estado() · cuadro() · sonido(on?) · coloca() · dice(texto)
(() => {
  'use strict';
  const shell = window.flipShell;
  if (!shell || typeof _renderCamEngineFrame !== 'function') return;
  const $ = id => document.getElementById(id);
  const body = document.body;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const tap = (kind, x) => { try { if (window.flipFeel) flipFeel.tap(kind, 'down', x); } catch (_) {} };
  const DIG_MAX = 8, RING = [[4, 3], [9, 16], [1, 1], [16, 9]];

  // ── Estado del zoom ─────────────────────────────────────────────────────────
  // z: el zoom total. El sensor pone su parte (hasta su tope); el resto es recorte, centrado en c (la
  // fuente, de 0 a 1, sin espejo).
  const Z = { z: 1, cx: 0.5, cy: 0.5, shown: 0, frames: 0, ms: 0 };
  const hw = () => (typeof camZoomSupported !== 'undefined' && camZoomSupported ? { min: camZoomMin, max: camZoomMax } : null);
  function limites() { const h = hw(); return h ? { min: Math.min(1, h.min), max: Math.max(h.max, DIG_MAX) } : { min: 1, max: DIG_MAX }; }
  const sensorDe = z => { const h = hw(); return h ? clamp(z, h.min, h.max) : 1; };
  const digitalDe = z => Math.max(1, z / sensorDe(z));
  // Lo que se ve a 1× de la fuente (el recorte centrado de los motores), en fracción de la fuente.
  function vista() {
    const sw = (typeof vid !== 'undefined' && vid.videoWidth) || 16, sh = (typeof vid !== 'undefined' && vid.videoHeight) || 9;
    const sa = sw / sh, oa = (display.width || 4) / (display.height || 3);
    return sa > oa ? { fx: oa / sa, fy: 1 } : { fx: 1, fy: sa / oa };
  }
  const espejo = () => typeof camMirror === 'function' && camMirror();
  // El centro, dentro de lo que se ve a 1× (a 1× queda en el centro: alejar no da saltos).
  function sujeta(cx, cy, d) {
    const { fx, fy } = vista(), hx = fx / 2 - fx / (2 * d), hy = fy / 2 - fy / (2 * d);
    return [clamp(cx, 0.5 - hx, 0.5 + hx), clamp(cy, 0.5 - hy, 0.5 + hy)];
  }
  // El punto de la fuente que está bajo un punto del visor (u: 0…1 sobre la imagen).
  function fuenteBajo(u, z, cx, cy) {
    const { fx, fy } = vista(), d = digitalDe(z), ux = espejo() ? 1 - u.x : u.x;
    return { x: cx + (ux - 0.5) * fx / d, y: cy + (u.y - 0.5) * fy / d };
  }
  // Pone el zoom z dejando el punto de la fuente s bajo el punto del visor u.
  function pon(z, u, s) {
    const d = digitalDe(z);
    if (u && s && d > 1.0005) {
      const { fx, fy } = vista(), ux = espejo() ? 1 - u.x : u.x;
      [Z.cx, Z.cy] = sujeta(s.x - (ux - 0.5) * fx / d, s.y - (u.y - 0.5) * fy / d, d);
    } else [Z.cx, Z.cy] = sujeta(Z.cx, Z.cy, d);
    Z.z = z;
    sensor(sensorDe(clamp(z, limites().min, limites().max)));
    indica();
  }
  // El zoom del sensor: el último pedido gana; uno a la vez (la cámara marca el paso).
  let hwBusy = false, hwWant = null;
  function sensor(v) {
    if (!hw()) return;
    hwWant = v;
    if (hwBusy) return;
    hwBusy = true;
    (async () => {
      while (hwWant != null) {
        const next = hwWant; hwWant = null;
        if (typeof camZoomValue !== 'undefined' && Math.abs(next - camZoomValue) < 0.004) continue;
        try { await _applyCamZoom(next); } catch (_) {}
      }
      hwBusy = false;
    })();
  }

  // ── El recorte, en la fuente de la cámara ───────────────────────────────────
  const scratch = { preview: null, capture: null };
  function aplica(options) {
    if (!options || options.sinZoom || digitalDe(Z.z) <= 1.0005) return false;
    if (typeof activeTab === 'undefined' || activeTab !== 'cam') return false;
    if ((window.flipPortal && flipPortal.active) || (window.flipLab && flipLab.active)) return false;
    return !!stream && vid.videoWidth > 0;
  }
  function recorta(source, srcW, srcH, ctx, options) {
    const t0 = performance.now();
    const outW = options.outW || (ctx && ctx.canvas && ctx.canvas.width) || display.width, outH = options.outH || (ctx && ctx.canvas && ctx.canvas.height) || display.height;
    const sa = srcW / srcH, oa = outW / outH, fx = sa > oa ? oa / sa : 1, fy = sa > oa ? 1 : sa / oa;
    const d = clamp(digitalDe(Z.z), 1, limites().max * 1.6);
    const [cx, cy] = sujeta(Z.cx, Z.cy, d);
    const w = srcW * fx / d, h = srcH * fy / d, x = clamp(cx * srcW - w / 2, 0, srcW - w), y = clamp(cy * srcH - h / 2, 0, srcH - h);
    // (un recorte chico se agranda con suavizado: los motores de punto lo leerían a saltos)
    const k = Math.max(1, 720 / Math.max(w, h)), cw = Math.max(2, Math.round(w * k)), ch = Math.max(2, Math.round(h * k));
    const slot = options.path === 'capture' ? 'capture' : 'preview';
    let c = scratch[slot];
    if (!c) { c = scratch[slot] = document.createElement('canvas'); c._ctx = c.getContext('2d'); }
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    c._ctx.imageSmoothingEnabled = true; try { c._ctx.imageSmoothingQuality = 'high'; } catch (_) {}
    c._ctx.drawImage(source, x, y, w, h, 0, 0, cw, ch);
    if (slot === 'preview') { Z.frames++; Z.ms += (performance.now() - t0 - Z.ms) * 0.1; }
    return c;
  }
  const motor = _renderCamEngineFrame;
  _renderCamEngineFrame = function (source, srcW, srcH, targetCtx, mirror, options) {
    if (aplica(options)) {
      let c = null;
      try { c = recorta(source, srcW, srcH, targetCtx, options); } catch (_) { c = null; }
      if (c) return motor.call(this, c, c.width, c.height, targetCtx, mirror, options);
    }
    return motor.apply(this, arguments);
  };
  // Otra pista (girar la cámara, volver del reposo): el zoom vuelve a 1× (o al del sensor que trae).
  if (typeof _refreshCamZoomSupport === 'function') {
    const refresh = _refreshCamZoomSupport;
    _refreshCamZoomSupport = function (track) {
      const r = refresh.apply(this, arguments);
      const prev = Z.track; Z.track = track || null;
      if (track !== prev) { Z.z = hw() ? camZoomValue : 1; Z.cx = Z.cy = 0.5; }
      return r;
    };
  }
  // La perilla de AJUSTES (con zoom del sensor) sigue de mando fino: lo que marque, lo toma el gesto.
  const slider = $('camZoomSlider');
  if (slider) slider.addEventListener('input', () => { const v = parseFloat(slider.value); if (Number.isFinite(v)) { Z.z = v; Z.cx = Z.cy = 0.5; indica(); } });

  // ── La capa sobre el visor: ficha de cuadro, factor de zoom, nombre ─────────
  // (el cristal del visor fuera de la imagen —las franjas de arriba y abajo— es del cuerpo de la página, que deja al
  //  navegador desplazar y agrandar: un pellizco que empieza ahí se lo quedaría él. #gesVidrio cubre solo esas
  //  franjas —la imagen queda por el hueco, para quien escuche en #display— y no deja al navegador nada)
  const capa = shell.el('div', { id: 'gesCapa', class: 'ges-capa' }, `
    <div class="ges-vidrio" id="gesVidrio" aria-hidden="true"></div>
    <button class="ges-ficha" id="gesCuadro" type="button" data-feel="key" aria-label="Cuadro"><i aria-hidden="true"></i><span></span></button>
    <div class="ges-zoom" id="gesZoom" role="status" aria-live="off"></div>
    <div class="ges-nombre" id="gesNombre" role="status" aria-live="polite"></div>`);
  document.body.appendChild(capa);
  const ficha = $('gesCuadro'), zoomPill = $('gesZoom'), nombrePill = $('gesNombre');
  if (window.flipFavoritos) capa.appendChild(flipFavoritos.el);

  let zoomTimer = 0;
  function indica() {
    const L = limites(), z = clamp(Z.z, L.min, L.max);
    const txt = (z >= 9.95 ? Math.round(z) : (Math.round(z * 10) / 10).toFixed(1).replace(/\.0$/, '')) + '×';
    zoomPill.textContent = txt;
    zoomPill.classList.add('is-on');
    clearTimeout(zoomTimer);
    zoomTimer = setTimeout(() => zoomPill.classList.remove('is-on'), 1000);
    Z.shown = z;
  }
  let nombreTimer = 0;
  function dice(text, dir) {
    if (!text) return;
    nombrePill.textContent = text;
    nombrePill.style.setProperty('--de', dir ? (dir > 0 ? '18px' : '-18px') : '0px');
    nombrePill.classList.remove('is-on'); void nombrePill.offsetWidth; nombrePill.classList.add('is-on');
    clearTimeout(nombreTimer);
    nombreTimer = setTimeout(() => nombrePill.classList.remove('is-on'), 950);
  }

  // Dónde va cada cosa: sobre el cristal del visor, en la franja libre si la hay y si no, encima de la imagen.
  function coloca() {
    const on = body.dataset.tab === 'cam' && !body.classList.contains('portal-mode') && !(window.flipLab && flipLab.active);
    capa.hidden = !on;
    if (!on) return;
    const osd = $('osd'), g = osd ? osd.getBoundingClientRect() : null, r = display.getBoundingClientRect();
    if (!g || g.width < 40 || r.width < 40) { capa.hidden = true; return; }
    const top = Math.max(g.top, r.top), bottom = Math.min(g.bottom, r.bottom), left = Math.max(g.left, r.left), right = Math.min(g.right, r.right);
    const bandTop = top - g.top, bandBot = g.bottom - bottom;
    const vidrio = $('gesVidrio'), gw = Math.round(g.width), gh = Math.round(g.height);
    Object.assign(vidrio.style, { left: Math.round(g.left) + 'px', top: Math.round(g.top) + 'px', width: gw + 'px', height: gh + 'px' });
    const hx = Math.round(left - g.left), hy = Math.round(top - g.top), hw = Math.round(right - left), hh = Math.round(bottom - top);
    vidrio.style.clipPath = 'path(evenodd, "M0 0H' + gw + 'V' + gh + 'H0Z M' + hx + ' ' + hy + 'h' + hw + 'v' + hh + 'h' + (-hw) + 'Z")';
    const fh = 34;
    ficha.style.left = Math.round(left + 8) + 'px';
    ficha.style.top = Math.round(bandTop >= fh + 8 ? g.top + (bandTop - fh) / 2 : top + 8) + 'px';
    // (el factor, en medio; con una imagen angosta —9:16 en un teléfono— se iría encima de la ficha: a la derecha)
    const angosta = right - left < 300;
    zoomPill.classList.toggle('a-la-derecha', angosta);
    zoomPill.style.left = Math.round(angosta ? right - 8 : (left + right) / 2) + 'px';
    zoomPill.style.top = Math.round(bandTop >= fh + 8 ? g.top + (bandTop - 28) / 2 : top + 11) + 'px';
    nombrePill.style.left = Math.round((left + right) / 2) + 'px';
    nombrePill.style.top = Math.round((top + bottom) / 2) + 'px';
    const tira = window.flipFavoritos && flipFavoritos.el;
    if (tira) {
      const th = 40;
      tira.style.left = Math.round(left + 6) + 'px';
      tira.style.maxWidth = Math.round(right - left - 12) + 'px';
      tira.style.top = Math.round(bandBot >= th ? bottom + (bandBot - th) / 2 : bottom - th - 8) + 'px';
    }
    pintaFicha();
  }
  function pintaFicha() {
    const id = typeof _getCurrentAspectId === 'function' ? _getCurrentAspectId() : '4:3', [aw, ah] = id.split(':').map(Number);
    ficha.querySelector('span').textContent = id;
    const k = 12 / Math.max(aw, ah);
    const box = ficha.querySelector('i');
    box.style.width = Math.max(5, Math.round(aw * k)) + 'px'; box.style.height = Math.max(5, Math.round(ah * k)) + 'px';
    ficha.setAttribute('aria-label', 'Cuadro ' + id + '. Toca para pasar al siguiente');
    ficha.disabled = body.classList.contains('is-recording') || (typeof _flipRecBusy === 'function' && _flipRecBusy());
  }
  // El cuadro siguiente del anillo (si el puesto no está en él, el primero).
  function cuadro() {
    if (body.classList.contains('is-recording') || (typeof _flipRecBusy === 'function' && _flipRecBusy())) return null;
    const id = _getCurrentAspectId(), i = RING.findIndex(([w, h]) => w + ':' + h === id), [aw, ah] = RING[(i + 1) % RING.length];
    applyCamAspect(aw, ah);
    if (typeof flipAudioSettings === 'object' && flipAudioSettings && typeof saveFlipAudioSettings === 'function') saveFlipAudioSettings();
    pintaFicha();
    requestAnimationFrame(coloca);
    return aw + ':' + ah;
  }
  ficha.addEventListener('click', () => { const id = cuadro(); if (id) { ficha.classList.remove('pasa'); void ficha.offsetWidth; ficha.classList.add('pasa'); } });

  // ── El sonido de las teclas, a la vista ─────────────────────────────────────
  const SPK = 'M4 9.5h3.4L12 5.8v12.4l-4.6-3.7H4z';
  const ICON_ON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${SPK}"/><path d="M15.4 9.2a4 4 0 0 1 0 5.6M17.9 6.7a7.6 7.6 0 0 1 0 10.6"/></svg>`;
  const ICON_OFF = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${SPK}"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></svg>`;
  const sonidoKey = shell.el('button', { class: 'hw hw-candy sm', id: 'gesSonido', type: 'button', 'data-feel': 'none', 'aria-pressed': 'true' }, ICON_ON);
  const gear = $('shellSettings');
  if (gear && gear.parentElement) gear.parentElement.insertBefore(sonidoKey, gear);
  const sonando = () => !!(window.flipFeel && flipFeel.prefs().sound);
  function pintaSonido() {
    const on = sonando();
    sonidoKey.innerHTML = on ? ICON_ON : ICON_OFF;
    sonidoKey.classList.toggle('is-off', !on);
    sonidoKey.setAttribute('aria-pressed', String(on));
    sonidoKey.setAttribute('aria-label', on ? 'Sonido de las teclas: encendido. Toca para apagarlo' : 'Sonido de las teclas: apagado. Toca para encenderlo');
  }
  function sonido(on, x) {
    if (!window.flipFeel) return null;
    const want = on == null ? !sonando() : !!on;
    flipFeel.set({ sound: want });
    flipFeel.mount($('flipFeelPills'));                       // (las pastillas del panel, al día)
    pintaSonido();
    if (want) setTimeout(() => tap('switch', x), 0);          // la respuesta es la propia tecla: se oye
    return want;
  }
  sonidoKey.addEventListener('click', event => sonido(null, event.clientX));
  document.addEventListener('click', event => { if (event.target && event.target.closest && event.target.closest('[data-feel-pref]')) setTimeout(pintaSonido, 0); });
  pintaSonido();

  // ── Los dedos sobre el visor ─────────────────────────────────────────────────
  const rectImg = () => display.getBoundingClientRect();
  const enImagen = (x, y) => { const r = rectImg(); return { x: clamp((x - r.left) / r.width, 0, 1), y: clamp((y - r.top) / r.height, 0, 1) }; };
  function sobreVisor(e) {
    if (body.dataset.tab !== 'cam' || body.classList.contains('portal-mode') || (window.flipLab && flipLab.active)) return false;
    const t = e.target;
    if (!t || !(t === display || t.id === 'gesVidrio' || t.id === 'camBody' || t === body || t === document.documentElement)) return false;
    const osd = $('osd'), g = osd && osd.getBoundingClientRect();
    return !!g && e.clientX >= g.left && e.clientX <= g.right && e.clientY >= g.top && e.clientY <= g.bottom;
  }
  const vivo = () => !!stream && typeof vid !== 'undefined' && vid.videoWidth > 0;
  const P = new Map();          // dedos sobre el visor: id → { x, y, x0, y0, t0, libre }
  let pinza = null, anim = 0, lastTap = null;
  const stop = e => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); };
  function empiezaPinza() {
    const [a, b] = [...P.values()];
    cancelAnimationFrame(anim);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, u = enImagen(mid.x, mid.y);
    pinza = { ids: [...P.keys()], dist: Math.max(8, Math.hypot(a.x - b.x, a.y - b.y)), z0: Z.z, s: fuenteBajo(u, Z.z, Z.cx, Z.cy), u };
    for (const p of P.values()) p.libre = false;
    // lo que el primer dedo empezaba (un trazo de PÍXEL FINO) se deshace
    try { if (window.flipPixel && flipPixel.cancelaMano) flipPixel.cancelaMano(); } catch (_) {}
    body.classList.add('ges-pellizco');
  }
  function muevePinza() {
    const [a, b] = pinza.ids.map(id => P.get(id));
    if (!a || !b) return;
    const L = limites(), dist = Math.max(8, Math.hypot(a.x - b.x, a.y - b.y));
    let z = pinza.z0 * dist / pinza.dist;
    // tope elástico: pasado el límite, cuesta cada vez más
    if (z > L.max) z = L.max * Math.pow(z / L.max, 0.22); else if (z < L.min) z = L.min * Math.pow(z / L.min, 0.22);
    const u = enImagen((a.x + b.x) / 2, (a.y + b.y) / 2);
    pinza.u = u;
    pon(z, u, pinza.s);
  }
  function terminaPinza() {
    const L = limites(), u = pinza.u, s = fuenteBajo(u, Z.z, Z.cx, Z.cy);
    pinza = null;
    body.classList.remove('ges-pellizco');
    if (Z.z > L.max || Z.z < L.min) anima(clamp(Z.z, L.min, L.max), u, 260, s);
    else if (Math.abs(Z.z - 1) < 0.04 && !hw()) anima(1, u, 120, s);
  }
  // Zoom animado hasta z, con el punto u quieto.
  function anima(target, u, ms, s) {
    cancelAnimationFrame(anim);
    const from = Z.z, t0 = performance.now(), keep = s || (u ? fuenteBajo(u, Z.z, Z.cx, Z.cy) : null);
    const step = now => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      pon(from * Math.pow(target / from, e), u, keep);
      if (k < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  addEventListener('pointerdown', e => {
    if (e.isPrimary) { P.clear(); if (pinza) { pinza = null; body.classList.remove('ges-pellizco'); } }   // (un toque nuevo: lo de antes ya terminó)
    if (!sobreVisor(e) || !vivo()) return;
    P.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), libre: false, tipo: e.pointerType });
    if (P.size === 2 && !pinza && !(typeof camStickerSelId !== 'undefined' && camStickerSelId !== null)) { empiezaPinza(); stop(e); }
    else if (P.size > 2 && pinza) stop(e);
  }, true);
  // (al final de su camino: si nadie tomó el dedo —ni la lámina, ni una pegatina—, está libre para deslizar)
  addEventListener('pointerdown', e => { const p = P.get(e.pointerId); if (p && P.size === 1 && !e.defaultPrevented) p.libre = true; });
  addEventListener('pointermove', e => {
    const p = P.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (pinza && pinza.ids.includes(e.pointerId)) { muevePinza(); stop(e); }
  }, true);
  const suelta = e => {
    const p = P.get(e.pointerId);
    if (!p) return;
    P.delete(e.pointerId);
    if (pinza && pinza.ids.includes(e.pointerId)) {
      terminaPinza();
      for (const q of P.values()) q.libre = false;
      lastTap = null;
      return;
    }
    if (e.type !== 'pointerup' || !p.libre) return;
    const dx = e.clientX - p.x0, dy = e.clientY - p.y0, dt = performance.now() - p.t0;
    // deslizar de lado: favorito siguiente (el dedo va a la izquierda) o anterior
    if (Math.abs(dx) >= 48 && Math.abs(dx) > 1.6 * Math.abs(dy) && dt < 900) {
      lastTap = null;
      const dir = dx < 0 ? 1 : -1, name = window.flipFavoritos ? flipFavoritos.paso(dir) : '';
      if (name) { dice(name, dir); tap('slide', e.clientX); }
      return;
    }
    // dos toques: 1× ↔ 2× (desde otro zoom, a 1×)
    if (Math.hypot(dx, dy) < 12 && dt < 320) {
      const now = performance.now();
      if (lastTap && now - lastTap.t < 330 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
        lastTap = null;
        const u = enImagen(e.clientX, e.clientY), L = limites();
        anima(Z.z > 1.05 ? Math.max(1, L.min) : Math.min(2, L.max), u, 220);
        tap('tick', e.clientX);
      } else lastTap = { t: now, x: e.clientX, y: e.clientY };
    } else lastTap = null;
  };
  addEventListener('pointerup', suelta, true);
  addEventListener('pointercancel', suelta, true);
  // La rueda (o el pellizco del panel táctil, que llega como rueda con Ctrl): zoom hacia el cursor.
  addEventListener('wheel', e => {
    if (!sobreVisor(e) || !vivo()) return;
    e.preventDefault();
    cancelAnimationFrame(anim);
    const L = limites(), u = enImagen(e.clientX, e.clientY), s = fuenteBajo(u, Z.z, Z.cx, Z.cy);
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    const z = clamp(Z.z * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0022)), L.min, L.max);
    pon(z, u, s);
  }, { passive: false });

  // ── Teclado ──────────────────────────────────────────────────────────────────
  const abierto = () => !!document.querySelector('#shellLauncher.is-open, #shellViewer.is-open, .flip-settings-panel.open') || [$('clonGaleria'), $('texGaleria')].some(g => g && !g.hidden);
  addEventListener('keydown', e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
    if (e.key === 'm' || e.key === 'M') { e.preventDefault(); sonido(); return; }
    if (body.dataset.tab !== 'cam' || body.classList.contains('portal-mode') || abierto()) return;
    if (t && t.closest && t.closest('.cs-knob, .cs-toggle')) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const dir = e.key === 'ArrowRight' ? 1 : -1, name = window.flipFavoritos ? flipFavoritos.paso(dir) : '';
      if (name) dice(name, dir);
    } else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); ficha.click(); }
  });

  // ── Estilos ──────────────────────────────────────────────────────────────────
  const css = document.createElement('style');
  css.textContent = `
body[data-tab="cam"] #display { touch-action: none; }
/* (debajo de los datos del visor, #osd, z 7: un aviso suyo queda encima de la tira; encima de la imagen, z 3) */
.ges-capa { position: fixed; inset: 0; z-index: 6; pointer-events: none; }
.ges-capa[hidden] { display: none; }
.ges-capa > * { position: fixed; pointer-events: auto; }
.ges-vidrio { touch-action: none; background: transparent; }
.ges-ficha { display: inline-flex; align-items: center; gap: 7px; height: 34px; padding: 0 12px 0 11px; border: 0; border-radius: 17px; background: rgba(9, 10, 11, .56); color: #F4F1EA; font: 700 12px/1 var(--si-fuente, var(--font-ui, system-ui)); letter-spacing: .02em; font-variant-numeric: tabular-nums; cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.ges-ficha::after { content: ''; position: absolute; inset: -6px; }
.ges-ficha i { display: block; box-sizing: border-box; border: 1.6px solid currentColor; border-radius: 2px; }
.ges-ficha:disabled { display: none; }
.ges-ficha.pasa span { animation: gesPasa .22s cubic-bezier(.3, 1.3, .5, 1); }
@keyframes gesPasa { from { transform: translateY(5px); opacity: .2; } }
.ges-zoom, .ges-nombre { pointer-events: none !important; transform: translateX(-50%); padding: 6px 11px; border-radius: 999px; background: rgba(9, 10, 11, .58); color: #F4F1EA; font: 700 13px/1 var(--si-fuente, var(--font-ui, system-ui)); font-variant-numeric: tabular-nums; letter-spacing: .01em; white-space: nowrap; opacity: 0; transition: opacity .28s; }
.ges-zoom.is-on { opacity: 1; transition: opacity .08s; }
.ges-zoom.a-la-derecha { transform: translateX(-100%); }
.ges-nombre { transform: translate(-50%, -50%); padding: 9px 15px; font-size: 15px; }
.ges-nombre.is-on { animation: gesNombre .95s ease forwards; }
@keyframes gesNombre { 0% { opacity: 0; transform: translate(calc(-50% + var(--de, 0px)), -50%); } 14% { opacity: 1; transform: translate(-50%, -50%); } 72% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, -50%); } }
.ges-tira { display: flex; align-items: center; gap: 5px; height: 40px; padding: 3px; box-sizing: border-box; border-radius: 20px; background: rgba(9, 10, 11, .42); touch-action: pan-x; }
body[data-piel="interfaz"] :is(.ges-tira, .ges-ficha, .ges-zoom, .ges-nombre) { background: var(--si-visor-pildora, rgba(9, 10, 11, .56)); }
.ges-tira > button, .ges-fav { flex: 0 0 auto; position: relative; width: 34px; height: 34px; padding: 0; border: 0; border-radius: 17px; background: transparent; color: #F4F1EA; cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.ges-tira > button[hidden], .ges-favs[hidden] { display: none; }
.ges-estrella { font-size: 0 !important; color: rgba(244, 241, 234, .66) !important; }
.ges-estrella::before { content: '☆'; font: 21px/34px system-ui, sans-serif; }
.ges-estrella.is-on::before { content: '★'; color: var(--si-acento, #3FAE6A); }
body[data-piel="objeto"] .ges-estrella.is-on::before { color: #F2C14E; }
.ges-estrella.sella::before { display: inline-block; animation: gesSella .26s cubic-bezier(.3, 1.4, .5, 1); }
@keyframes gesSella { from { transform: scale(.6); } }
.ges-estrella:disabled { opacity: .35; }
.ges-favs { display: flex; gap: 5px; min-width: 0; overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
.ges-favs::-webkit-scrollbar { display: none; }
.ges-fav { border-radius: 9px; }
.ges-fav i { position: absolute; inset: 0; border-radius: 9px; background-size: cover; background-position: center; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .22); }
.ges-fav span { position: absolute; left: 1px; right: 1px; bottom: 1px; padding: 1px 0; border-radius: 0 0 8px 8px; background: rgba(9, 10, 11, .62); font: 700 8px/1 var(--si-fuente, var(--font-ui, system-ui)); letter-spacing: .02em; text-align: center; overflow: hidden; white-space: nowrap; }
.ges-fav.is-on i { box-shadow: 0 0 0 2px #F4F1EA, inset 0 0 0 1px rgba(0, 0, 0, .3); }
.ges-fav b { display: none; position: absolute; top: -5px; right: -5px; min-width: 17px; height: 17px; padding: 0 3px; box-sizing: border-box; border-radius: 9px; background: var(--si-acento, #3FAE6A); color: #fff; font: 800 10px/17px var(--si-fuente, var(--font-ui, system-ui)); text-align: center; box-shadow: 0 0 0 1.5px rgba(9, 10, 11, .7); }
body[data-piel="objeto"] .ges-fav b { background: #F2C14E; color: #15160F; }
.ges-tira.varios .ges-fav::after { content: ''; position: absolute; top: -4px; right: -4px; width: 13px; height: 13px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px rgba(244, 241, 234, .85); background: rgba(9, 10, 11, .5); }
.ges-tira.varios .ges-fav.elegido::after { display: none; }
.ges-fav.elegido b { display: block; }
.ges-fav.no-rafaga { opacity: .32; }
.ges-tira.varios .ges-fav.no-rafaga::after { display: none; }
.ges-fav.pulso i { animation: gesPulso .3s ease; }
@keyframes gesPulso { 40% { transform: scale(1.14); } }
.ges-varios svg { width: 19px; height: 19px; display: block; margin: auto; }
.ges-varios.is-on { background: var(--si-acento, #3FAE6A) !important; color: #fff !important; }
body[data-piel="objeto"] .ges-varios.is-on { background: #F2C14E !important; color: #15160F !important; }
.ges-varios em { position: absolute; right: 1px; bottom: 0; font: 800 9px/1 var(--si-fuente, var(--font-ui, system-ui)); font-style: normal; }
#deckShutter .ges-rafaga { position: absolute; z-index: 5; top: -2px; right: -6px; min-width: 26px; height: 22px; padding: 0 6px; box-sizing: border-box; border-radius: 11px; background: #F4F1EA; color: #15160F; font: 800 12px/22px var(--si-fuente, var(--font-ui, system-ui)); font-variant-numeric: tabular-nums; text-align: center; pointer-events: none; box-shadow: 0 2px 6px rgba(0, 0, 0, .3); }
#deckShutter .ges-rafaga[hidden] { display: none; }
body[data-piel="interfaz"] #gesSonido { --si-m: transparent; --si-f: none; --si-canto: none; color: var(--si-tinta) !important; width: 44px !important; height: 44px !important; --si-iy: 4px; --si-ix: 4px; flex: 0 0 auto; }
body[data-piel="interfaz"] #gesSonido:active { --si-m: var(--si-tecla); --si-f: var(--si-f-tecla); --si-canto: ''; }
#gesSonido svg { width: 21px; height: 21px; }
#gesSonido.is-off svg { opacity: .62; }
body:not([data-tab]) #gesSonido { display: none; }
@media (orientation: landscape) and (max-height: 540px) { #gesSonido { display: none !important; } }`;
  document.head.appendChild(css);

  // ── Cuándo recolocar ─────────────────────────────────────────────────────────
  let cola = false;
  const luego = () => { if (cola) return; cola = true; requestAnimationFrame(() => { cola = false; coloca(); }); };
  new ResizeObserver(luego).observe(display);
  const osdEl = $('osd'); if (osdEl) new ResizeObserver(luego).observe(osdEl);
  addEventListener('resize', luego);
  new MutationObserver(luego).observe(body, { attributes: true, attributeFilter: ['class', 'data-tab', 'data-piel'] });
  new MutationObserver(luego).observe(display, { attributes: true, attributeFilter: ['style', 'width', 'height'] });
  setInterval(() => { if (!capa.hidden || body.dataset.tab === 'cam') coloca(); }, 700);
  coloca();

  window.flipGestos = {
    coloca, dice, cuadro, sonido,
    // zoom(z, {x, y}): pone el zoom con el punto (0…1 sobre la imagen) quieto; sin argumentos, lo dice.
    zoom(z, u) { if (z != null) { const L = limites(); pon(clamp(z, L.min, L.max), u || { x: 0.5, y: 0.5 }, fuenteBajo(u || { x: 0.5, y: 0.5 }, Z.z, Z.cx, Z.cy)); } return { z: Z.z, sensor: sensorDe(Z.z), digital: digitalDe(Z.z), c: [Z.cx, Z.cy] }; },
    estado: () => ({ z: +Z.z.toFixed(4), sensor: +sensorDe(Z.z).toFixed(4), digital: +digitalDe(Z.z).toFixed(4), c: [+Z.cx.toFixed(4), +Z.cy.toFixed(4)], limites: limites(), hw: hw(), dedos: P.size, pinza: !!pinza, indicador: zoomPill.classList.contains('is-on') ? zoomPill.textContent : '', recorteMs: +Z.ms.toFixed(3), recortes: Z.frames, sonido: sonando() }),
  };
})();
