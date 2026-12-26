// FLIP · GESTOS del visor de CÁMARA (v136): zoom con dos dedos, cuadro a un toque, deslizar entre looks
// y el sonido de las teclas a la vista.
//
//   · ZOOM: dos dedos sobre el visor acercan y alejan, sin saltos; el punto entre los dedos se queda bajo
//     los dedos mientras el zoom es recorte (digital). Con zoom del sensor (`getCapabilities().zoom`) se usa
//     el sensor hasta su tope y después recorte; sin él, recorte hasta 8×. Topes con rebote elástico. El
//     factor sale un instante en la pantallita de la barra (o, sin ella, en el marco) y se va solo. Dos toques alternan 1× y 2× (desde cualquier
//     zoom, dos toques vuelven a 1×). En computadora: la rueda o el pellizco del panel táctil.
//     El recorte se hace en la FUENTE de la cámara, antes del motor (se envuelve `_renderCamEngineFrame`): el
//     visor, la foto (también la toma del sensor, que ya viene al encuadre del vídeo) y el video salen
//     igual. A 1× no se toca nada: la imagen es la de siempre punto por punto.
//   · Un dedo hace lo de siempre en cada cámara (pegatinas, la lámina de PÍXEL FINO…): lo que otro toma
//     no llega aquí. Un dedo libre que se desliza de lado pasa al look siguiente de lo que enseña la banda
//     (flipShell.pasoLook: con Favoritos abierto, los favoritos; si no, los looks del cajón puesto); dos dedos son
//     del zoom (si había un trazo de PÍXEL FINO a medias, se deshace: `flipPixel.cancelaMano`).
//   · CUADRO: una ficha arriba en el RIEL DERECHO dice la proporción puesta y un toque pasa a la
//     siguiente (4:3 → 9:16 → 1:1 → 16:9). Va por `applyCamAspect`, como el mando de AJUSTES y el del engrane,
//     que quedan sincronizados. Grabando no sale (no se puede cambiar el cuadro a media toma).
//   · LOS RIELES (v137): nada va encima de la imagen y la imagen no se encoge por ellos. Un riel delgado y sin
//     fondo con CUADRO, la estrella, los favoritos y VARIOS (favoritos.js) y, solo en las cámaras con colores que
//     elegir, el de COLOR (colores.js). Viven en el margen que deja el cuadro: al lado de la imagen (derecha e
//     izquierda) o, si la imagen llena el ancho (4:3, 1:1, 16:9 en un teléfono de pie), tendidos en horizontal
//     debajo (CUADRO y favoritos) y encima (COLOR); se elige la disposición que deja la imagen más grande. CUADRO
//     queda siempre en la esquina de abajo a la derecha de la imagen. Los avisos (#osdHint) van al ancho de la
//     imagen y el contador de grabación (#osdRec), donde está CUADRO.
//   · Lo que se encimaba en la pantalla de CÁMARA (v137): las teclas rápidas de la banda bajan a un segundo
//     renglón cuando no caben junto a la variante (piel INTERFAZ), las filas de teclas de la piel OBJETO bajan
//     de renglón en vez de cortarse, la pantallita de la barra encoge la letra (y si no basta dice solo la
//     variante) y los rótulos largos de la tira de cámaras van en dos renglones.
//   · SONIDO de las teclas: una tecla con su altavoz en la barra de arriba (junto al engrane) lo apaga y lo
//     enciende; es la misma preferencia de feel.js (`flipFeel.set({sound})`) y las pastillas del panel siguen
//     al día. No es el AUDIO de la grabación (el micrófono de la barra).
//   · Teclado (computadora): ← → look anterior / siguiente (como deslizar), F cuadro siguiente, M sonido de las teclas.
//
//   flipGestos.zoom(z?, {x,y}?) · estado() · cuadro() · sonido(on?) · coloca() · dice(texto) · rieles()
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
  // (lentes.js: con el gran angular puesto —otra cámara—, su 1× es el 0,5× de la principal; «base» es ese factor)
  const base = () => (window.flipLente ? flipLente.base() : 1);
  function limites() {
    const h = hw(), b = base(), L = h ? { min: b * Math.min(1, h.min), max: Math.max(b * h.max, DIG_MAX) } : { min: b, max: DIG_MAX };
    const a = window.flipLente && !flipLente.fijo() ? flipLente.abierto() : null;      // (grabando no se cambia de cámara)
    if (a && a.modo === 'lente') L.min = Math.min(L.min, a.z);
    return L;
  }
  const sensorDe = z => { const h = hw(); return h ? clamp(z / base(), h.min, h.max) : 1; };
  const digitalDe = z => Math.max(1, z / (base() * sensorDe(z)));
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
    window.flipLente?.quiere(clamp(z, limites().min, limites().max));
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
      if (track !== prev) {
        // (cambio de lente a medio zoom: se queda en el que llevaban los dedos)
        if (window.flipLente && flipLente.sigue() && track) sensor(sensorDe(Z.z)); else Z.z = (hw() ? camZoomValue : 1) * base();
        Z.cx = Z.cy = 0.5;
        window.flipLente?.quiere(Z.z);
      }
      return r;
    };
  }
  // La perilla de AJUSTES (con zoom del sensor) sigue de mando fino: lo que marque, lo toma el gesto.
  const slider = $('camZoomSlider');
  if (slider) slider.addEventListener('input', () => { const v = parseFloat(slider.value); if (Number.isFinite(v)) { Z.z = v * base(); Z.cx = Z.cy = 0.5; window.flipLente?.quiere(Z.z); indica(); } });

  // ── La capa del visor: el cristal fuera de la imagen, los dos rieles, el factor y el nombre ─────────
  // (el cristal del visor fuera de la imagen —el marco— es del cuerpo de la página, que deja al navegador
  //  desplazar y agrandar: un pellizco que empieza ahí se lo quedaría él. #gesVidrio cubre solo el marco
  //  —la imagen queda por el hueco, para quien escuche en #display— y no deja al navegador nada)
  const capa = shell.el('div', { id: 'gesCapa', class: 'ges-capa' }, `
    <div class="ges-vidrio" id="gesVidrio" aria-hidden="true"></div>
    <div class="ges-riel" id="gesRiel" role="group" aria-label="Cuadro y favoritos">
      <button class="ges-ficha" id="gesCuadro" type="button" data-feel="key" aria-label="Cuadro"><i aria-hidden="true"></i><span></span></button>
    </div>
    <div class="ges-zoom" id="gesZoom" role="status" aria-live="off"></div>
    <div class="ges-nombre" id="gesNombre" role="status" aria-live="polite"></div>`);
  document.body.appendChild(capa);
  const ficha = $('gesCuadro'), zoomPill = $('gesZoom'), nombrePill = $('gesNombre'), riel = $('gesRiel');
  if (window.flipFavoritos) riel.appendChild(flipFavoritos.el);
  const favoritos = riel.querySelector('.ges-favs');
  if (favoritos) shell.cameraStrip?.(favoritos, { ficha: 44 });
  const rielColor = window.flipColores ? flipColores.el : null;
  if (rielColor) capa.appendChild(rielColor);

  // El factor de zoom: en la pantallita de la barra, como cualquier mando que se mueve (shell.readout); sin
  // pantallita (apaisado), en el marco. «indicador» (estado) es lo que se está diciendo, se vea donde se vea.
  let zoomTimer = 0, indicador = '';
  const pantallita = () => { const l = $('shellLcd'); return !!(l && l.offsetParent && l.getBoundingClientRect().width >= 60); };
  function indica() {
    const L = limites(), z = clamp(Z.z, L.min, L.max);
    const txt = (z >= 9.95 ? Math.round(z) : (Math.round(z * 10) / 10).toFixed(1).replace(/\.0$/, '')) + '×';
    indicador = txt;
    zoomPill.textContent = txt;
    if (pantallita() && shell.readout) { shell.readout('ZOOM', txt, (Math.log(z) - Math.log(L.min)) / Math.max(1e-6, Math.log(L.max) - Math.log(L.min))); zoomPill.classList.remove('is-on'); }
    else zoomPill.classList.add('is-on');
    clearTimeout(zoomTimer);
    zoomTimer = setTimeout(() => { zoomPill.classList.remove('is-on'); indicador = ''; }, 1000);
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

  // ── Sitio para los rieles: viven en el margen que deja el cuadro ─────────────────────
  // Dos disposiciones; en cada cuadro, ventana y piel se elige la que deja la imagen MÁS GRANDE (empate: lateral):
  //   · LATERAL: el riel de CUADRO y favoritos a la derecha de la imagen; el de COLOR, a la izquierda (44 px de ancho).
  //   · FRANJA: los mismos rieles tendidos en horizontal, pegados a la imagen y fuera de ella: CUADRO y favoritos
  //     en una franja justo DEBAJO (alineada a la derecha) y COLOR justo ENCIMA (44 px de alto). Gana cuando la
  //     imagen llena el ancho (4:3, 1:1, 16:9 en un teléfono de pie): la imagen conserva su ancho de siempre.
  //   · MIXTA (solo con colores, cuando ninguna de las dos deja la imagen entera: 1:1 en 395 × 741): COLOR de lado a
  //     la izquierda y CUADRO tendido debajo; cuesta un riel en cada sentido en vez de dos en el mismo.
  //   Si el marco de ese lado ya mide 44 px, la imagen no se mueve; si no, deja lo justo y se arrima al otro lado
  //   (se envuelve `flipShellGlass`, que es lo que mide `relayout`, y #display se corre con --ges-l/r/t/b).
  // CUADRO queda siempre en la esquina de abajo a la derecha de la imagen: el riel lateral crece hacia arriba.
  const RIEL = 44, FRANJA = 44;
  const enCam = () => body.dataset.tab === 'cam' && !body.classList.contains('portal-mode') && !(window.flipLab && flipLab.active);
  const quiere = () => { const on = enCam(); return { der: on, izq: on && !!(window.flipColores && flipColores.quiere()) }; };
  let reserva = { modo: 'lateral', l: 0, r: 0, t: 0, b: 0, firma: '' };
  const telefonoVertical = matchMedia('(max-width: 1023px) and (orientation: portrait)');
  const pocoAlto = matchMedia('(max-height: 760px)');
  const bandaFija = () => body.classList.contains('camara-un-nivel');
  const consolaVertical = () => telefonoVertical.matches && $('camDeck').classList.contains('nav-camera');
  function bandasNormales(g, colores) {
    const juntas = pocoAlto.matches;
    const arriba = colores || juntas ? FRANJA : 0, abajo = juntas ? 0 : FRANJA;
    // Ancla la paleta para los seis formatos. Solo aparta el mínimo necesario
    // para que el formato más ancho no deje más de 96 px entre dos piezas.
    const libre = (g.h - arriba - abajo - g.w * 9 / 16) / 2;
    const margen = colores ? Math.max(0, Math.ceil(libre - 95)) : 0;
    return { modo: 'franja', l: 0, r: 0, t: arriba + margen, b: abajo + margen, margen };
  }
  function bandasVerticales(g, colores) {
    return $('camDeck').dataset.visor
      ? { modo: 'franja', l: 0, r: 0, t: 0, b: FRANJA, margen: 0 }
      : bandasNormales(g, colores);
  }
  // El plan de un cuadro de proporción a en el cristal g, con los rieles q.
  function plan(g, q, a) {
    const L = q.izq ? RIEL : 0, R = q.der ? RIEL : 0, T = q.izq ? FRANJA : 0, B = q.der ? FRANJA : 0;
    // Las muestras permanecen arriba. En pantallas cortas CUADRO comparte esa
    // franja y ambas tiras conservan su desplazamiento horizontal independiente.
    if (consolaVertical()) return bandasVerticales(g, q.izq);
    const wl = Math.max(40, Math.min(g.w - L - R, g.h * a));
    const x0 = clamp((g.w - wl) / 2, L, Math.max(L, g.w - R - wl));
    const hf = Math.max(40, Math.min(g.h - T - B, g.w / a)), wf = hf * a;
    const juntoBarra = body.dataset.piel === 'interfaz' && !q.izq
      && matchMedia('(max-width: 600px) and (orientation: portrait)').matches;
    const y0 = juntoBarra ? 0 : clamp((g.h - hf) / 2, T, Math.max(T, g.h - B - hf));
    const lateral = { modo: 'lateral', area: wl * (wl / a), l: x0, r: g.w - x0 - wl, t: 0, b: 0 };
    const franja = { modo: 'franja', area: wf * hf, l: 0, r: 0, t: y0, b: g.h - y0 - hf };
    let mejor = franja.area > lateral.area * 1.005 ? franja : lateral;
    if (q.izq) {
      const wm = Math.max(40, Math.min(g.w - L, (g.h - B) * a)), hm = wm / a;
      const xm = clamp((g.w - wm) / 2, L, Math.max(L, g.w - wm)), ym = clamp((g.h - hm) / 2, 0, Math.max(0, g.h - B - hm));
      const mixta = { modo: 'mixta', area: wm * hm, l: xm, r: g.w - xm - wm, t: ym, b: g.h - ym - hm };
      if (mixta.area > mejor.area * 1.005) mejor = mixta;
    }
    return mejor;
  }
  const vidrioOriginal = window.flipShellGlass;
  if (typeof vidrioOriginal === 'function') {
    window.flipShellGlass = function () {
      const fija = bandaFija();
      const g = vidrioOriginal.apply(this, arguments);
      const root = document.documentElement.style;
      const q = quiere();
      const pon = (o, firma) => { reserva = { ...o, firma }; for (const k of ['l', 'r', 't', 'b']) root.setProperty('--ges-' + k, (o[k] || 0) + 'px'); formas(); };
      if (fija) {
        pon({ modo: 'franja', l: 0, r: 0, t: 0, b: 0 }, q.izq + ',' + q.der);
        return g;
      }
      if (!g || !(q.der || q.izq)) { pon({ modo: 'lateral', l: 0, r: 0, t: 0, b: 0 }, ''); return g; }
      const a = typeof OUT_W !== 'undefined' && OUT_H ? OUT_W / OUT_H : (display.width || 4) / (display.height || 3);
      const p = plan(g, q, a), o = { modo: p.modo };
      for (const k of ['l', 'r', 't', 'b']) o[k] = Math.max(0, Math.floor(p[k]));   // (hacia abajo: el hueco nunca queda un px más chico que la imagen)
      pon(o, q.izq + ',' + q.der);
      return { w: Math.max(40, g.w - o.l - o.r), h: Math.max(40, g.h - o.t - o.b) };
    };
  }
  // Cada riel va de lado («riel») o tendido («franja») según la disposición: CUADRO tendido en FRANJA y MIXTA; COLOR solo en FRANJA.
  function formas() {
    const der = reserva.modo === 'lateral' ? 'riel' : 'franja', izq = reserva.modo === 'franja' ? 'franja' : 'riel';
    if (riel.dataset.forma !== der) riel.dataset.forma = der;
    if (rielColor && rielColor.dataset.forma !== izq) rielColor.dataset.forma = izq;
  }
  // (si cambia qué rieles hacen falta —otra cámara con o sin colores, otra pestaña—, se vuelve a medir)
  const remide = () => { if (typeof relayout === 'function') { try { relayout(); } catch (_) {} } if (shell.measureDeck) shell.measureDeck(); };

  // Un riel lateral: pegado a la imagen en su lado del marco (a lo más 14 px de aire), nunca sobre ella. El de la
  // derecha se apoya en la esquina de abajo de la imagen y crece hacia arriba; el de COLOR baja desde la de arriba.
  const alto = () => document.documentElement.clientHeight || innerHeight, ancho = () => document.documentElement.clientWidth || innerWidth;
  function colocaRiel(node, lado, g, r) {
    const band = lado === 'der' ? g.right - r.right : r.left - g.left;
    const aire = clamp((band - RIEL) / 2, 0, 14);
    const x = lado === 'der' ? Math.min(g.right - RIEL, r.right + aire) : Math.max(g.left, r.left - aire - RIEL);
    Object.assign(node.style, { left: Math.round(x) + 'px', right: '', maxWidth: '' });
    if (lado === 'der') {
      const abajo = Math.min(g.bottom, r.bottom) - (r.bottom >= g.bottom - 2 ? 4 : 0);
      Object.assign(node.style, { top: '', bottom: Math.round(alto() - abajo) + 'px', maxHeight: Math.max(RIEL, Math.round(abajo - g.top - 4)) + 'px' });
    } else {
      const top = Math.max(g.top, r.top) + (r.top <= g.top + 2 ? 4 : 0);
      // En OBJETO ancho la consola queda más abajo que el bisel. Ese margen completa la última muestra.
      const wideObject = body.dataset.piel === 'objeto' && matchMedia('(min-width: 768px) and (min-height: 541px)').matches;
      const bottom = wideObject ? Math.max(g.bottom, $('camDeck').getBoundingClientRect().top) : g.bottom;
      Object.assign(node.style, { bottom: '', top: Math.round(top) + 'px', maxHeight: Math.max(RIEL, Math.round(bottom - top - 4)) + 'px' });
    }
  }
  // Una franja: justo debajo (CUADRO y favoritos, alineada a la derecha) o justo encima (COLOR) de la imagen, a su ancho.
  function colocaFranja(node, lado, g, r) {
    if (consolaVertical()) {
      const bajoElVisor = !!$('camDeck').dataset.visor;
      const juntos = bajoElVisor || pocoAlto.matches;
      const arriba = !bajoElVisor && (juntos || lado === 'arriba');
      const margen = bandasVerticales({ w: g.width, h: g.height }, quiere().izq).margen;
      const y = arriba ? g.top + margen : g.bottom - margen - FRANJA;
      const cuadro = lado === 'abajo';
      const boton = bajoElVisor ? $('navCameraToggle').offsetWidth : 0;
      const inicio = boton ? boton + 8 : 0;
      const espacioColor = quiere().izq ? 2 * RIEL + 8 : 0;
      const espacioCuadro = g.width - inicio - espacioColor;
      // El ancho natural incluye las miniaturas fuera del área de desplazamiento.
      // scrollWidth del riel exterior mide solo la ventana ya encogida.
      const teclas = [...riel.querySelectorAll('button')].filter(key => key.offsetWidth).length;
      const anchoCuadro = juntos ? Math.min(espacioCuadro, teclas * RIEL) : g.width;
      const disponible = cuadro ? anchoCuadro : g.width - inicio - (juntos ? anchoCuadro + 8 : 0);
      Object.assign(node.style, { top: Math.round(y) + 'px', bottom: '', maxHeight: '',
        maxWidth: (cuadro ? disponible : Math.floor(disponible / RIEL) * RIEL) + 'px',
        left: cuadro ? '' : Math.round(g.left + inicio) + 'px', right: cuadro ? Math.round(ancho() - g.right) + 'px' : '' });
      return;
    }
    const band = lado === 'abajo' ? g.bottom - r.bottom : r.top - g.top;
    const aire = clamp(band - FRANJA, 0, 4);
    const y = lado === 'abajo' ? Math.min(g.bottom - FRANJA, r.bottom + aire) : Math.max(g.top, r.top - aire - FRANJA);
    const izq = Math.max(g.left, r.left), der = Math.min(g.right, r.right);
    const anchoFranja = lado === 'arriba' ? Math.floor((der - izq) / RIEL) * RIEL : Math.round(der - izq);
    Object.assign(node.style, { top: Math.round(y) + 'px', bottom: '', maxHeight: '', maxWidth: anchoFranja + 'px' });
    if (lado === 'abajo') Object.assign(node.style, { left: '', right: Math.round(ancho() - der) + 'px' });
    else Object.assign(node.style, { right: '', left: Math.round(izq) + 'px' });
  }

  // Dónde va cada cosa: los rieles en el marco; el factor y el nombre, en la franja libre si la hay y si no,
  // un instante sobre la imagen.
  function coloca() {
    const on = enCam();
    capa.hidden = !on;
    const q = quiere(), firma = q.izq + ',' + q.der;
    const fija = bandaFija();
    const destino = fija ? $('cameraHome') : capa;
    if (riel.parentElement !== destino) {
      for (const node of [riel, rielColor].filter(Boolean)) {
        for (const prop of ['left', 'right', 'top', 'bottom', 'max-width', 'max-height']) node.style.removeProperty(prop);
        for (const list of node.querySelectorAll('[aria-orientation]')) list.setAttribute('aria-orientation', fija ? 'horizontal' : 'vertical');
      }
      destino.append(riel);
      if (rielColor) {
        if (fija) shell.cameraColor?.mount(rielColor);
        else capa.append(rielColor);
      }
    }
    shell.cameraColor?.paint(q.izq);
    if (firma !== reserva.firma && (on || reserva.firma)) {
      reserva.firma = firma;
      if (!fija) remide();
    }
    if (!on) {
      // (PORTAL y los demás módulos: los avisos y las esquinas vuelven a lo suyo, centrados en el cristal)
      for (const [id, props] of [['osdHint', ['left', 'max-width', 'bottom']], ['osdRec', ['left', 'top']], ['osdFrame', ['left', 'right', 'top', 'bottom']]]) { const n = $(id); if (n) for (const p of props) n.style.removeProperty(p); }
      { const rec = $('osdRec'); if (rec) rec.hidden = pantallita(); }
      return;
    }
    const osd = $('osd'), g = osd ? osd.getBoundingClientRect() : null, r = display.getBoundingClientRect();
    if (!g || g.width < 40 || r.width < 40) { capa.hidden = true; return; }
    const top = Math.max(g.top, r.top), bottom = Math.min(g.bottom, r.bottom), left = Math.max(g.left, r.left), right = Math.min(g.right, r.right);
    formas();
    const derF = riel.dataset.forma === 'franja', izqF = !!rielColor && rielColor.dataset.forma === 'franja';
    const bandTop = top - g.top - (izqF && q.izq ? FRANJA + 4 : 0), bandBot = g.bottom - bottom - (derF ? FRANJA + 4 : 0);
    const vidrio = $('gesVidrio'), gw = Math.round(g.width), gh = Math.round(g.height);
    Object.assign(vidrio.style, { left: Math.round(g.left) + 'px', top: Math.round(g.top) + 'px', width: gw + 'px', height: gh + 'px' });
    const hx = Math.round(left - g.left), hy = Math.round(top - g.top), hw = Math.round(right - left), hh = Math.round(bottom - top);
    vidrio.style.clipPath = 'path(evenodd, "M0 0H' + gw + 'V' + gh + 'H0Z M' + hx + ' ' + hy + 'h' + hw + 'v' + hh + 'h' + (-hw) + 'Z")';
    if (!fija) {
      if (derF) colocaFranja(riel, 'abajo', g, r); else colocaRiel(riel, 'der', g, r);
    }
    if (rielColor) {
      rielColor.hidden = !q.izq;
      if (q.izq) {
        if (!fija) {
          if (izqF) colocaFranja(rielColor, 'arriba', g, r); else colocaRiel(rielColor, 'izq', g, r);
        }
        flipColores.paint();
      }
    }
    // el factor (sin pantallita) y el nombre: en lo que queda libre de las franjas de arriba o de abajo; si no, sobre la imagen un instante
    const cx = Math.round((left + right) / 2);
    const enFranja = h => bandTop >= h + 6 ? g.top + bandTop / 2 : bandBot >= h + 6 ? g.bottom - bandBot / 2 : null;
    const fz = enFranja(26), fn = enFranja(34);
    zoomPill.style.left = cx + 'px';
    zoomPill.style.top = Math.round(fz != null ? fz : top + 22) + 'px';
    nombrePill.style.left = cx + 'px';
    nombrePill.style.top = Math.round(fn != null ? fn : (top + bottom) / 2) + 'px';
    nombrePill.style.maxWidth = Math.round(Math.max(120, right - left - 16)) + 'px';
    // los avisos del visor, al ancho de la imagen y sobre su borde de abajo (no tapan los rieles ni las franjas)
    const hint = $('osdHint');
    if (hint) { hint.style.left = Math.round(cx - g.left) + 'px'; hint.style.maxWidth = Math.round(Math.max(120, right - left - 16)) + 'px'; hint.style.bottom = Math.round(g.bottom - bottom + 12) + 'px'; }
    // (un solo reloj de grabación: si la pantallita de la barra se ve, ella dice «REC 00:00»; si no —apaisado—, donde está CUADRO)
    const rec = $('osdRec'), fr = ficha.getBoundingClientRect();
    if (rec) { rec.hidden = pantallita(); rec.style.left = Math.round(fr.left - g.left) + 'px'; rec.style.top = Math.round(fr.top - g.top) + 'px'; }
    // las esquinas de encuadre, sobre la imagen aunque ya no esté centrada en el cristal
    const marco = $('osdFrame');
    if (marco) Object.assign(marco.style, { left: Math.round(r.left - g.left + r.width * 0.07) + 'px', right: Math.round(g.right - r.right + r.width * 0.07) + 'px', top: Math.round(r.top - g.top + r.height * 0.07) + 'px', bottom: Math.round(g.bottom - r.bottom + r.height * 0.07) + 'px' });
    pintaFicha();
  }
  function pintaFicha() {
    const id = typeof _getCurrentAspectId === 'function' ? _getCurrentAspectId() : '4:3', [aw, ah] = id.split(':').map(Number);
    // (solo si cambia: reponer el mismo texto cambia su nodo, y WebKit no da el clic si el nodo de debajo cambió entre bajar y subir el dedo)
    { const sp = ficha.querySelector('span'); if (sp.textContent !== id) sp.textContent = id; }
    const k = 12 / Math.max(aw, ah);
    const box = ficha.querySelector('i');
    box.style.width = Math.max(5, Math.round(aw * k)) + 'px'; box.style.height = Math.max(5, Math.round(ah * k)) + 'px';
    { const al = 'Cuadro ' + id + '. Toca para pasar al siguiente'; if (ficha.getAttribute('aria-label') !== al) ficha.setAttribute('aria-label', al); }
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

  // El interruptor está en Formato y audio › Teclas.
  const sonando = () => !!(window.flipFeel && flipFeel.prefs().sound);
  function sonido(on, x) {
    if (!window.flipFeel) return null;
    const want = on == null ? !sonando() : !!on;
    flipFeel.set({ sound: want });
    flipFeel.mount($('flipFeelPills'));                       // (las pastillas del panel, al día)
    if (want) setTimeout(() => tap('switch', x), 0);          // la respuesta es la propia tecla: se oye
    return want;
  }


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
    // deslizar de lado: el look siguiente (el dedo va a la izquierda) o el anterior
    if (Math.abs(dx) >= 48 && Math.abs(dx) > 1.6 * Math.abs(dy) && dt < 900) {
      lastTap = null;
      const dir = dx < 0 ? 1 : -1, name = shell.pasoLook ? shell.pasoLook(dir) : '';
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
    if (t && t.closest && t.closest('.cs-bank, .cs-toggle')) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const dir = e.key === 'ArrowRight' ? 1 : -1, name = shell.pasoLook ? shell.pasoLook(dir) : '';
      if (name) dice(name, dir);
    } else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); ficha.click(); }
  });

  // ── Estilos ──────────────────────────────────────────────────────────────────
  const css = document.createElement('style');
  css.id = 'gesEstilos';
  css.textContent = `
body[data-tab="cam"] #display { touch-action: none; }
/* La imagen deja sitio a los rieles (--ges-l / --ges-r, ver flipShellGlass): 0 cuando el marco ya alcanza. */
body[data-tab="cam"] #display { left: calc(var(--glass-x) + var(--ges-l, 0px)) !important; right: calc(var(--glass-x) + var(--ges-r, 0px)) !important; top: calc(var(--glass-top) + var(--ges-t, 0px)) !important; bottom: calc(var(--glass-bottom) + var(--ges-b, 0px)) !important; }
@media (orientation: landscape) and (max-height: 540px) {
  body[data-tab="cam"] #display { left: calc(var(--glass-x) + env(safe-area-inset-left, 0px) + var(--ges-l, 0px)) !important; right: calc(var(--deck-w) + var(--lcd-rim) + 2px + var(--ges-r, 0px)) !important; top: calc(var(--glass-top) + var(--ges-t, 0px)) !important; bottom: calc(var(--glass-bottom) + var(--ges-b, 0px)) !important; }
}
/* (debajo de los datos del visor, #osd, z 7; encima de la imagen, z 3) */
.ges-capa { position: fixed; inset: 0; z-index: 6; pointer-events: none;
  --ges-tinta: #F4F1EA; --ges-suave: rgba(244, 241, 234, .66); --ges-acento: #F2C14E; --ges-sobre-acento: #15160F; --ges-sombra: 0 1px 2px rgba(0, 0, 0, .6); }
body[data-piel="interfaz"] .ges-capa { --ges-tinta: var(--si-banda-tinta, #20261A); --ges-suave: var(--si-banda-suave, #565A48); --ges-acento: var(--si-acento, #008048); --ges-sobre-acento: var(--si-sobre-acento, #FFF5E4); --ges-sombra: none; }
.ges-capa[hidden] { display: none; }
.ges-capa > * { position: fixed; pointer-events: auto; }
.ges-vidrio { touch-action: none; background: transparent; }
/* Los rieles: una columna de 44 px sin fondo, en el marco, con la tinta de la piel. */
.ges-riel { display: flex; flex-direction: column; align-items: center; width: 44px; min-height: 0; box-sizing: border-box; color: var(--ges-tinta); }
/* (el de la derecha se apoya abajo: CUADRO en la esquina de abajo de la imagen, la estrella encima, luego los favoritos y VARIOS) */
#gesRiel, #gesRiel > .ges-tira { flex-direction: column-reverse; }
.ges-riel[hidden] { display: none !important; }
.ges-ficha { flex: 0 0 auto; position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; width: 44px; height: 46px; padding: 0; border: 0; border-radius: 12px; background: transparent; color: var(--ges-tinta); font: 800 11px/1 var(--si-fuente, var(--font-ui, system-ui)); letter-spacing: -.01em; font-variant-numeric: tabular-nums; text-shadow: var(--ges-sombra); cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.ges-ficha i { display: block; box-sizing: border-box; border: 1.7px solid currentColor; border-radius: 2px; }
.ges-ficha:disabled { visibility: hidden; }
.ges-ficha:active { transform: scale(.93); }
.ges-ficha.pasa span { animation: gesPasa .22s cubic-bezier(.3, 1.3, .5, 1); }
@keyframes gesPasa { from { transform: translateY(5px); opacity: .2; } }
/* (grabando, el contador va donde estaba CUADRO: en el riel, no sobre la imagen) */
body[data-tab="cam"] #osdRec { flex-direction: column; gap: 4px; width: 44px; height: 46px; justify-content: center; font-size: 11px; letter-spacing: 0; }
.ges-zoom, .ges-nombre { pointer-events: none !important; transform: translate(-50%, -50%); padding: 6px 11px; border-radius: 999px; background: rgba(9, 10, 11, .62); color: #F4F1EA; font: 700 13px/1 var(--si-fuente, var(--font-ui, system-ui)); font-variant-numeric: tabular-nums; letter-spacing: .01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-sizing: border-box; opacity: 0; transition: opacity .28s; }
.ges-zoom.is-on { opacity: 1; transition: opacity .08s; }
.ges-nombre { padding: 9px 15px; font-size: 15px; }
.ges-nombre.is-on { animation: gesNombre .95s ease forwards; }
@keyframes gesNombre { 0% { opacity: 0; transform: translate(calc(-50% + var(--de, 0px)), -50%); } 14% { opacity: 1; transform: translate(-50%, -50%); } 72% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, -50%); } }
body[data-piel="interfaz"] :is(.ges-zoom, .ges-nombre) { background: var(--si-visor-pildora, rgba(9, 10, 11, .62)); color: var(--si-marfil, #F4F1EA); }
/* La tira de favoritos, de pie: estrella, miniaturas (se desliza en vertical si son muchas) y VARIOS. */
.ges-tira { display: flex; flex-direction: column; align-items: center; flex: 0 1 auto; width: 44px; min-height: 0; padding: 0; box-sizing: border-box; background: none; touch-action: pan-y; }
.ges-tira > button, .ges-fav { flex: 0 0 auto; position: relative; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 12px; background: transparent; color: var(--ges-tinta); cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.ges-tira > button[hidden], .ges-favs[hidden] { display: none; }
.ges-estrella { font-size: 0 !important; color: var(--ges-suave) !important; }
.ges-estrella::before { content: '☆'; font: 23px/44px system-ui, sans-serif; text-shadow: var(--ges-sombra); }
.ges-estrella.is-on::before { content: '★'; color: var(--ges-acento); }
.ges-estrella.sella::before { display: inline-block; animation: gesSella .26s cubic-bezier(.3, 1.4, .5, 1); }
@keyframes gesSella { from { transform: scale(.6); } }
.ges-estrella:disabled { opacity: .35; }
.ges-favs { position: relative; display: flex; flex-direction: column; align-items: center; flex: 0 1 auto; width: 44px; min-height: 0; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; -webkit-overflow-scrolling: touch; touch-action: pan-y; }
.ges-favs::-webkit-scrollbar { display: none; }
.ges-fav i { position: absolute; left: 6px; top: 6px; width: 32px; height: 32px; border-radius: 9px; background-size: cover; background-position: center; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .22), 0 1px 3px rgba(0, 0, 0, .25); }
.ges-fav span { position: absolute; left: 7px; right: 7px; bottom: 5px; padding: 1px 0; border-radius: 0 0 8px 8px; background: rgba(9, 10, 11, .62); color: #F4F1EA; font: 700 8px/1 var(--si-fuente, var(--font-ui, system-ui)); letter-spacing: .02em; text-align: center; overflow: hidden; white-space: nowrap; }
.ges-fav.is-on i { box-shadow: 0 0 0 2px var(--ges-tinta), inset 0 0 0 1px rgba(0, 0, 0, .3); }
.ges-fav b { display: none; position: absolute; top: 0; right: 1px; min-width: 17px; height: 17px; padding: 0 3px; box-sizing: border-box; border-radius: 9px; background: var(--ges-acento); color: var(--ges-sobre-acento); font: 800 10px/17px var(--si-fuente, var(--font-ui, system-ui)); text-align: center; box-shadow: 0 0 0 1.5px rgba(9, 10, 11, .55); }
.ges-tira.varios .ges-fav::after { content: ''; position: absolute; top: 1px; right: 2px; width: 13px; height: 13px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px var(--ges-tinta); background: rgba(9, 10, 11, .35); }
.ges-tira.varios .ges-fav.elegido::after { display: none; }
.ges-fav.elegido b { display: block; }
.ges-fav.no-rafaga { opacity: .32; }
.ges-tira.varios .ges-fav.no-rafaga::after { display: none; }
.ges-fav.pulso i { animation: gesPulso .3s ease; }
@keyframes gesPulso { 40% { transform: scale(1.14); } }
.ges-varios svg { width: 20px; height: 20px; display: block; margin: auto; filter: drop-shadow(var(--ges-sombra)); }
.ges-varios.is-on { background: var(--ges-acento) !important; color: var(--ges-sobre-acento) !important; }
.ges-varios.is-on svg { filter: none; }
.ges-varios em { position: absolute; right: 3px; bottom: 2px; font: 800 9px/1 var(--si-fuente, var(--font-ui, system-ui)); font-style: normal; }
/* FRANJA (la imagen llena el ancho): los rieles se tienden en horizontal, 44 de alto, pegados a la imagen. La de
   CUADRO, debajo y alineada a la derecha (CUADRO en la esquina, la estrella a su izquierda, los favoritos —que se
   deslizan de lado— y VARIOS); la de COLOR, encima y alineada a la izquierda. */
.ges-riel[data-forma="franja"] { width: auto; height: 44px; min-width: 0; flex-direction: row; }
#gesRiel[data-forma="franja"], #gesRiel[data-forma="franja"] > .ges-tira { flex-direction: row-reverse; }
#gesRiel[data-forma="franja"] .ges-ficha { height: 44px; gap: 4px; }
#gesRiel[data-forma="franja"] .ges-tira { width: auto; height: 44px; min-width: 0; touch-action: pan-x; }
#gesRiel[data-forma="franja"] .ges-favs { flex-direction: row; width: auto; height: 44px; min-width: 0; overflow-x: auto; overflow-y: hidden; touch-action: pan-x; }
#deckShutter .ges-rafaga { position: absolute; z-index: 5; top: -2px; right: -6px; min-width: 26px; height: 22px; padding: 0 6px; box-sizing: border-box; border-radius: 11px; background: #F4F1EA; color: #15160F; font: 800 12px/22px var(--si-fuente, var(--font-ui, system-ui)); font-variant-numeric: tabular-nums; text-align: center; pointer-events: none; box-shadow: 0 2px 6px rgba(0, 0, 0, .3); }
#deckShutter .ges-rafaga[hidden] { display: none; }

/* ── Nada se encima en la pantalla de CÁMARA (v137) ── */
/* INTERFAZ: si las teclas rápidas de una cámara no caben junto a la variante, bajan a un segundo renglón. */
body[data-piel="interfaz"] #camDeck .si-banda-cabeza.ges-dos-filas { grid-template-columns: minmax(0, 1fr) auto !important; grid-template-rows: 50px auto; height: auto !important; row-gap: 0; padding-bottom: 6px; }
body[data-piel="interfaz"] #camDeck .si-banda-cabeza.ges-dos-filas > .si-variante { grid-column: 1; grid-row: 1; min-width: 0; }
body[data-piel="interfaz"] #camDeck .si-banda-cabeza.ges-dos-filas > i { display: none; }
body[data-piel="interfaz"] #camDeck .si-banda-cabeza.ges-dos-filas > .si-abrir { grid-column: 2 !important; grid-row: 1; }
body[data-piel="interfaz"] #camDeck .si-banda-cabeza.ges-dos-filas > .si-rapidas { grid-column: 1 / -1 !important; grid-row: 2; justify-self: start; max-width: 100%; flex-wrap: wrap; gap: 0 4px; padding: 3px; margin: -3px; }
/* (las teclas rápidas nunca se encogen hasta cortar su palabra: en apaisado la regla de las filas del cajón las encogía) */
body[data-piel="interfaz"] #camDeck .si-rapidas .si-chip { flex: 0 0 auto; max-width: none; }
body[data-piel="interfaz"] #camDeck .si-banda-cabeza.ges-dos-filas > .si-rapidas .si-chip { padding: 0 9px !important; }
/* OBJETO: las filas de teclas propias de una cámara bajan de renglón en vez de cortar la palabra. */
body:not([data-piel="interfaz"]) #camDeck .reaccion-teclas:not([hidden]) { flex-wrap: wrap; justify-content: center; row-gap: 6px; }
body:not([data-piel="interfaz"]) #camDeck .reaccion-teclas .hw-keycap { flex: 1 0 auto; min-width: max-content; max-width: 50%; }
/* INTERFAZ: los rótulos largos de la tira de cámaras (las películas) van en dos renglones. */
body[data-piel="interfaz"] .look:not(.is-on) span { white-space: normal !important; text-overflow: clip !important; display: -webkit-box !important; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-height: 1.05 !important; padding-top: 9px !important; overflow-wrap: anywhere; }
/* Apaisado: la barra es una columna de 244 px (OBJETO: sin la flecha, «CÁMARA» cabe entero). */
@media (orientation: landscape) and (max-height: 540px) {
  body:not([data-piel="interfaz"]) #shellModule > svg.chev { display: none; }
  /* (INTERFAZ: con las teclas rápidas en otro renglón la columna de 351 px no da: la cabecera va prieta, las teclas
     a 40 px —el mínimo del dedo— y la tira de cámaras más baja, para que FOTO / VIDEO no se salgan por abajo) */
  body[data-piel="interfaz"] #camDeck .si-banda-cabeza.ges-dos-filas { grid-template-rows: 44px auto; padding-bottom: 0; }
  body[data-piel="interfaz"] #camDeck .si-banda-cabeza.ges-dos-filas > .si-rapidas .si-chip { height: 40px !important; min-height: 40px !important; }
  body[data-piel="interfaz"] #camDeck.ges-banda-dos .deck-looks-track { height: 62px !important; }
  body[data-piel="interfaz"] #camDeck.ges-banda-dos .look { height: 62px !important; grid-template-rows: 34px 1fr; }
  body[data-piel="interfaz"] #camDeck.ges-banda-dos .look i { height: 34px !important; }
  body[data-piel="interfaz"] #camDeck.ges-banda-dos .look span { padding-top: 4px !important; }
  body[data-piel="interfaz"] #camDeck.ges-banda-dos .deck-left { gap: 8px !important; }
}
/* ── Sin textos de relleno (v137, inventario de la auditoría G2–G6) ── */
/* La pantallita dice la cámara y nada más: fuera los cuadros por segundo, el formato y el subtítulo de cada módulo
   (STAGE sigue diciendo su tempo en esa línea). */
body:not(.stage-mode) :is(#lcdFps, #lcdFormat) { display: none !important; }
/* AJUSTES de AUTO 03: sin la frase que repetía el nombre de la variante («DAY · exposición directa…»). */
#auto03ModeNote { display: none !important; }
/* AJUSTES se cierra con la ✕ de MODOS y CARRETE. */
#palettes #btnCamEditClose svg { display: block; width: 18px; height: 18px; margin: auto; }
/* ── La consola de AJUSTES de la cámara (v137): blancos de toque de 40 px o más y nada encimado ──
   La placa crece de 240 a 276 unidades (console.js mide la unidad con ese alto): pestañas, teclas, interruptores,
   teclas de pegatina, de formato y de ranuras a 42; las páginas con dos filas de perillas caben enteras (antes
   la segunda fila de CHISPA quedaba debajo de las pestañas: las de 3 por fila tomaban la perilla de una sola fila). */
body[data-tab="cam"] #palettes { height: calc(276 * var(--cu)) !important; }
body[data-tab="cam"] #palettes > .cs-pane { height: calc(198 * var(--cu)) !important; }
body[data-tab="cam"] #palettes .cs-pane[data-cs-rows="2"][data-cs-n] { --cs-k: 64; }
body[data-tab="cam"] #palettes .cs-pane[data-cs-rows="2"][data-cs-n] .cs-slot { height: calc(99 * var(--cu)) !important; }
body[data-tab="cam"] #palettes .cs-pane .cs-slot > [class$="-lbl"] { margin-top: calc(2 * var(--cu)) !important; }   /* (el rótulo ya no se mete 2 px en su perilla) */
body[data-tab="cam"] #palettes .cs-pane[data-cs-rows="2"][data-cs-n] .cs-slot > [class$="-lbl"] { margin-top: calc(3 * var(--cu)) !important; }
body[data-tab="cam"] #palettes > #csSections { height: calc(44 * var(--cu)) !important; bottom: calc(12 * var(--cu)) !important; }
body[data-tab="cam"] #palettes #csSections .cs-key { height: calc(44 * var(--cu)) !important; }
body[data-tab="cam"] #palettes .cs-keys:not(#camStickerToolRow) { height: calc(66 * var(--cu)) !important; }
body[data-tab="cam"] #palettes .cs-keys button, body[data-tab="cam"] #palettes .cs-pane .cs-key { height: calc(42 * var(--cu)) !important; }
body[data-tab="cam"] #palettes .cs-toggle { height: calc(42 * var(--cu)) !important; margin: calc((var(--cs-k, 74) - 42) / 2 * var(--cu)) 0 !important; }
body[data-tab="cam"] #palettes #camStickerToolRow button, body[data-tab="cam"] #palettes #camStickerPanel button { min-height: calc(42 * var(--cu)) !important; height: calc(42 * var(--cu)) !important; }
body[data-tab="cam"] #palettes #palColorTabs button, body[data-tab="cam"] #palettes #palCustomSlots .pcs-slot { min-height: calc(42 * var(--cu)) !important; height: calc(42 * var(--cu)) !important; }
body[data-tab="cam"] #palettes #palFreeBox input[type="color"] { height: calc(42 * var(--cu)) !important; }
#palettes .cs-cerrar svg { display: block; width: 18px; height: 18px; margin: auto; }
/* La pantallita: el nombre que no cabe ni con la letra más chica dice solo la variante. */
.ges-corto { font-size: 0 !important; }
.ges-corto::after { content: attr(data-corto); font-size: var(--ges-fs, 12px); }`;
  document.head.appendChild(css);

  // ── La banda (INTERFAZ): ¿caben las teclas rápidas junto a la variante? ────────
  const visto = n => !!n && !n.hidden && getComputedStyle(n).display !== 'none';
  function banda() {
    if (bandaFija()) return;
    const head = document.querySelector('#camDeck .si-banda-cabeza');
    if (!head) return;
    let dos = false;
    if (body.dataset.piel === 'interfaz' && head.offsetParent && !head.classList.contains('nav-quick')) {
      const raps = [...head.querySelectorAll(':scope > .si-rapidas')].filter(visto);
      if (raps.length) {
        const cs = getComputedStyle(head), avail = head.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), gap = parseFloat(cs.columnGap) || 8;
        const anchoFila = n => { const kids = [...n.children].filter(visto); return kids.reduce((s, c) => s + c.getBoundingClientRect().width, 0) + Math.max(0, kids.length - 1) * (parseFloat(getComputedStyle(n).columnGap) || 6); };
        const v = head.querySelector('.si-variante'), ab = head.querySelector('.si-abrir');
        const vw = v ? Math.max(56, ...[...v.children].map(c => c.scrollWidth)) : 56;
        const aw = ab && visto(ab) ? Math.max(40, [...ab.children].filter(visto).reduce((s, c) => s + c.getBoundingClientRect().width, 0) + 12) : 0;
        const need = vw + raps.reduce((s, n) => s + anchoFila(n), 0) + aw + gap * (raps.length + 1);
        dos = need > avail + 0.5;
      }
    }
    if (head.classList.contains('ges-dos-filas') !== dos) head.classList.toggle('ges-dos-filas', dos);
    { const deck = $('camDeck'); if (deck && deck.classList.contains('ges-banda-dos') !== dos) deck.classList.toggle('ges-banda-dos', dos); }   // (sin :has, que Safari antes de 15.4 no entiende)
  }

  // ── La pantallita de la barra: la letra encoge hasta que cabe; si ni así, solo la variante ────────
  // (no se cambia el texto —lo pone shell.js y lo leen otros—: el corto va en un ::after)
  // disponible(el) → el ancho que tiene (fraccional); cabe(el, avail) → si su letra cabe
  function ajusta(el, disponible, minimo, cabeEn) {
    if (!el || !el.offsetParent) return;
    el.classList.remove('ges-corto'); el.style.removeProperty('font-size');
    const avail = disponible(el);
    if (!(avail > 0)) return;
    const base = parseFloat(getComputedStyle(el).fontSize) || 13;
    let fs = base;
    const cabe = () => cabeEn(el, avail);
    while (!cabe() && fs > minimo) { fs = Math.max(minimo, fs - 0.5); el.style.setProperty('font-size', fs + 'px', 'important'); }
    if (cabe()) return;
    const t = el.textContent, k = t.lastIndexOf(' · ');
    if (k <= 0) return;
    el.style.removeProperty('font-size');
    el.dataset.corto = t.slice(k + 3);
    el.classList.add('ges-corto');
    fs = base; el.style.setProperty('--ges-fs', fs + 'px');
    while (!cabe() && fs > minimo) { fs = Math.max(minimo, fs - 0.5); el.style.setProperty('--ges-fs', fs + 'px'); }
  }
  // (el hueco de su renglón, menos lo que ocupan sus hermanos; o su propia caja si es él quien recorta)
  const hueco = el => { const p = el.parentElement; if (!p) return 0; const cs = getComputedStyle(p); let w = p.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth); const gap = parseFloat(cs.columnGap) || 0; for (const c of p.children) if (c !== el && visto(c)) w -= c.getBoundingClientRect().width + gap; return w; };
  const propio = el => el.clientWidth;
  const enHueco = (el, avail) => Math.max(el.scrollWidth, el.getBoundingClientRect().width) <= avail - 0.5;
  const enSuCaja = el => el.scrollWidth <= el.clientWidth;
  let lcdPend = false;
  function pantallitaAjusta() {
    lcdPend = false;
    if (body.dataset.tab !== 'cam') return;
    ajusta($('lcdLook'), hueco, 9.5, enHueco);
    ajusta($('lcdParam'), hueco, 9.5, enHueco);
    ajusta($('shellModuleName'), propio, 8.5, enSuCaja);
    // (OBJETO: las teclas del aparato con su palabra; la letra encoge un poco antes que cortarla)
    if (!bandaFija() && body.dataset.piel !== 'interfaz') for (const k of document.querySelectorAll('#camDeck .deck-variants .hw-keycap')) {
      const t = [...k.children].find(c => c.tagName === 'SPAN' && c.textContent.trim()) || k;
      // (una tecla sin caja —escondida ella o su fila— no se mide: se le quita la letra encogida que traiga, o al
      //  mostrarse se quedaría chica aunque ya quepa; y la que sí se ve se vuelve a medir desde su tamaño entero)
      if (!visto(k) || !k.clientWidth) { t.style.removeProperty('font-size'); continue; }
      t.style.removeProperty('font-size');
      if (t === k || t.scrollWidth > t.clientWidth || k.scrollWidth > k.clientWidth) ajusta(t, propio, 7.5, x => x.scrollWidth <= x.clientWidth && k.scrollWidth <= k.clientWidth);
    }
  }
  const lcdLuego = () => { if (lcdPend) return; lcdPend = true; requestAnimationFrame(pantallitaAjusta); };
  { const lcd = $('shellLcd'); if (lcd) { new MutationObserver(lcdLuego).observe(lcd, { subtree: true, childList: true, characterData: true }); new MutationObserver(lcdLuego).observe(lcd, { attributes: true, attributeFilter: ['class'] }); } }

  // ── Cuándo recolocar ─────────────────────────────────────────────────────────
  let cola = false;
  const luego = () => { if (cola) return; cola = true; requestAnimationFrame(() => { cola = false; banda(); coloca(); pantallitaAjusta(); }); };
  new ResizeObserver(luego).observe(display);
  const osdEl = $('osd'); if (osdEl) new ResizeObserver(luego).observe(osdEl);
  addEventListener('resize', luego);
  new MutationObserver(luego).observe(body, { attributes: true, attributeFilter: ['class', 'data-tab', 'data-piel'] });
  new MutationObserver(luego).observe(display, { attributes: true, attributeFilter: ['style', 'width', 'height'] });
  // (la banda: cambian sus teclas rápidas, el nombre de la variante o el ancho)
  const cabeza = document.querySelector('#camDeck .si-banda-cabeza');
  if (cabeza) { new MutationObserver(luego).observe(cabeza, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] }); new ResizeObserver(luego).observe(cabeza); }
  // (el riel de colores: cambia la cámara —con o sin colores— o el modo de color)
  { const tabs = $('palColorTabs'); if (tabs) new MutationObserver(luego).observe(tabs, { attributes: true, attributeFilter: ['class'] }); }
  setInterval(() => { if (!bandaFija() && (!capa.hidden || body.dataset.tab === 'cam')) coloca(); }, 700);
  banda(); coloca(); pantallitaAjusta();

  const caja = el => { if (!el || el.hidden) return null; const b = el.getBoundingClientRect(); if (b.width < 1 && b.height < 1) return null; return { x: +b.left.toFixed(1), y: +b.top.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; };
  window.flipGestos = {
    coloca, dice, cuadro, sonido,
    irA(z, yaEsta) { const L = limites(), a = clamp(z, L.min, L.max); if (yaEsta) { cancelAnimationFrame(anim); pon(a); } else anima(a, { x: 0.5, y: 0.5 }, 200, { x: 0.5, y: 0.5 }); },
    bandasNormales: g => bandasNormales(g, quiere().izq),
    // zoom(z, {x, y}): pone el zoom con el punto (0…1 sobre la imagen) quieto; sin argumentos, lo dice.
    zoom(z, u) { if (z != null) { const L = limites(); pon(clamp(z, L.min, L.max), u || { x: 0.5, y: 0.5 }, fuenteBajo(u || { x: 0.5, y: 0.5 }, Z.z, Z.cx, Z.cy)); } return { z: Z.z, sensor: sensorDe(Z.z), digital: digitalDe(Z.z), c: [Z.cx, Z.cy] }; },
    estado: () => ({ z: +Z.z.toFixed(4), sensor: +sensorDe(Z.z).toFixed(4), digital: +digitalDe(Z.z).toFixed(4), c: [+Z.cx.toFixed(4), +Z.cy.toFixed(4)], limites: limites(), hw: hw(), dedos: P.size, pinza: !!pinza, indicador, recorteMs: +Z.ms.toFixed(3), recortes: Z.frames, sonido: sonando() }),
    // (pruebas) las cajas de la imagen, de los dos rieles y de cada tecla de los rieles, y el sitio reservado
    rieles: () => ({ imagen: caja(display), cristal: caja($('osd')), der: caja(riel), izq: rielColor ? caja(rielColor) : null, reserva: { l: reserva.l, r: reserva.r, t: reserva.t, b: reserva.b }, modo: reserva.modo, teclas: [riel, rielColor].filter(Boolean).flatMap(riel => [...riel.querySelectorAll('button, label')]).filter(b => !b.closest('[hidden]') && getComputedStyle(b).display !== 'none' && getComputedStyle(b).visibility !== 'hidden').map(b => ({ que: b.id || b.className, riel: b.closest('.ges-riel').id === 'gesRiel' ? 'der' : 'izq', caja: caja(b) })).filter(t => t.caja), dosFilas: !bandaFija() && !!(cabeza && cabeza.classList.contains('ges-dos-filas')) }),
  };
})();
