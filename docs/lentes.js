// FLIP · LUZ y LENTE de la cámara (v175).
//   · flipLuz: el rayito de la barra. Un toque enciende la luz del teléfono; otro la apaga. Vale para cualquier cámara, en
//     foto y en video: lo que alumbra se ve en el visor antes de disparar. Solo sale si la cámara abierta tiene luz.
//     (FLASH, en los mandos de FILM, sigue siendo el destello de una sola toma; con la luz encendida no hace falta.)
//   · flipLente: el gran angular, dentro del zoom. Hay tres clases de teléfono:
//       - la cámara trasera ya alcanza menos de 1× con su propio zoom: se usa ese;
//       - el gran angular es OTRA cámara y dice cuál es (iPhone): por debajo de 1× se abre esa;
//       - hay más cámaras traseras pero sin nombre (muchos Android): la primera vez que se pide se prueban, comparando lo
//         que ve cada una con lo que veía la principal; la que enseña lo mismo más chico es el gran angular. Se recuerda.
//   La tecla de zoom de la barra pasa por gran angular, 2× y 1×; con dos dedos se llega igual (gestos.js).
(function () {
  'use strict';
  const $ = id => document.getElementById(id), body = document.body, shell = window.flipShell;
  if (!shell) return;
  const KEY = 'flip.lente.ancho', OLVIDA = 30 * 86400000;
  const espera = ms => new Promise(ok => setTimeout(ok, ms));
  const pista = () => (stream && stream.getVideoTracks ? stream.getVideoTracks()[0] : null) || null;
  const viva = t => !!t && t.readyState === 'live';
  const grabando = () => body.classList.contains('is-recording') || (typeof _flipRecBusy === 'function' && _flipRecBusy());
  const ajustes = t => { try { return (t && t.getSettings && t.getSettings()) || {}; } catch (_) { return {}; } };
  const puede = t => { try { return (t && t.getCapabilities && t.getCapabilities()) || {}; } catch (_) { return {}; } };

  // ── Las dos teclas ──────────────────────────────────────────────────────────
  const RAYO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.2 2.8L5 13.6h5.6L9.4 21.2L19 9.8h-6.3z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>';
  const tecla = (id, html) => { const b = document.createElement('button'); b.type = 'button'; b.id = id; b.className = 'cam-mando'; b.dataset.feel = 'key'; b.innerHTML = html; b.hidden = true; return b; };
  const zoomKey = tecla('camZoomKey', '<span></span>'), luzKey = tecla('camLuzKey', RAYO);
  // De pie van en la barra, a la derecha del nombre; acostado, en la columna del disparador: la luz arriba y el zoom
  // abajo, con el disparador al centro. Si las siete no caben a 44 px, el zoom queda en los dos dedos.
  const acostado = matchMedia('(orientation: landscape) and (max-height: 540px)');
  function acomoda() {
    const canto = acostado.matches && body.classList.contains('camara-un-nivel'), casa = canto ? document.querySelector('#camDeck .deck-main') : $('shellTop');
    if (!casa) return;
    if (zoomKey.parentElement !== casa) {
      const sonido = canto ? null : $('shellAudio');     // (en computadora, la tecla de sonido se queda en su sitio)
      if (sonido && sonido.parentElement === casa) sonido.before(zoomKey, luzKey); else casa.append(zoomKey, luzKey);
    }
    const deck = $('camDeck'), enCam = body.dataset.tab === 'cam' && !body.classList.contains('portal-mode');
    const siete = innerHeight >= 7 * 44 + 6 * 8 + 16;
    const verZoom = enCam && viva(pista()) && (!canto || siete), verLuz = enCam && viva(pista()) && Luz.hay;
    if (zoomKey.hidden === verZoom) zoomKey.hidden = !verZoom;
    if (luzKey.hidden === verLuz) luzKey.hidden = !verLuz;
    // (sin luz —la frontal— su hueco se queda: el disparador va al centro y no se mueve al cambiar de cámara)
    const col = canto ? (verZoom ? 'luz zoom' : verLuz ? 'luz' : '') : '';
    if ((deck.dataset.mandos || '') !== col) { if (col) deck.dataset.mandos = col; else delete deck.dataset.mandos; }
    zoomKey.disabled = Lente.ocupada;
  }

  // ── La luz ──────────────────────────────────────────────────────────────────
  const Luz = { on: false, hay: false, turno: 0 };
  function pintaLuz() {
    luzKey.classList.toggle('is-on', Luz.on);
    luzKey.setAttribute('aria-pressed', String(Luz.on));
    luzKey.setAttribute('aria-label', 'Flash');
    window.flipFilmCuerpo?.syncUI?.();
    luzKey.title = Luz.on ? 'Apagar el flash' : 'Encender el flash';
  }
  async function ponLuz(on) {
    const t = pista(), turno = ++Luz.turno;
    if (on && (!Luz.hay || !viva(t))) return false;
    Luz.on = !!on; pintaLuz();
    if (!viva(t) || !Luz.hay) return Luz.on;
    let ok = await _camOrdena(t, { torch: Luz.on });
    if (turno !== Luz.turno || t !== pista()) return Luz.on;
    if (!ok && Luz.on) { Luz.on = false; pintaLuz(); flipToast('La cámara no prestó su luz. Vuelve a intentarlo.'); }
    return Luz.on;
  }
  luzKey.addEventListener('click', () => ponLuz(!Luz.on));

  // ── El lente ────────────────────────────────────────────────────────────────
  // ancho: { id, f } — la otra cámara y cuánto abre (0,5 = enseña el doble)
  const Lente = { ancho: null, no: false, otras: [], ocupada: false, sigue: false, pide: 0 };
  try {
    const g = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (g && g.id && g.f > 0.3 && g.f < 0.95) Lente.ancho = { id: g.id, f: g.f };
    else if (g && g.no && Date.now() - g.no < OLVIDA) Lente.no = true;
  } catch (_) {}
  const guarda = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (_) {} };
  const trasera = () => { const t = pista(), f = ajustes(t).facingMode; return f ? f === 'environment' : facingMode === 'environment'; };
  const minSensor = () => (camZoomSupported && camZoomMin < 0.95 ? camZoomMin : 0);
  const enAncho = () => !!Lente.ancho && ajustes(pista()).deviceId === Lente.ancho.id;
  // Cuánto abre la cámara puesta frente a la principal.
  const base = () => (enAncho() ? Lente.ancho.f : 1);
  // El zoom más abierto que hay: del sensor, de la otra cámara, «por buscar» (aún no se sabe cuál es) o ninguno.
  function abierto() {
    if (!trasera()) return null;
    if (minSensor()) return { modo: 'sensor', z: minSensor() };
    if (Lente.ancho && (enAncho() || Lente.otras.some(d => d.deviceId === Lente.ancho.id))) return { modo: 'lente', z: Lente.ancho.f };
    if (!Lente.no && !enAncho() && Lente.otras.length && /Android/i.test(navigator.userAgent)) return { modo: 'buscar', z: 0.5 };
    return null;
  }
  // Las demás cámaras traseras del teléfono.
  async function mira() {
    const t = pista(), mia = ajustes(t).deviceId;
    let todas = [];
    try { todas = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId); } catch (_) {}
    if (t !== pista()) return;
    const atras = d => { const f = puede(d).facingMode; return Array.isArray(f) && f.length ? f.includes('environment') : /back|rear|environment|trasera|posterior/i.test(d.label || ''); };
    Lente.otras = todas.filter(d => d.deviceId !== mia && atras(d));
    const ultra = Lente.otras.find(d => /ultra/i.test(d.label || ''));
    if (ultra && (!Lente.ancho || !todas.some(d => d.deviceId === Lente.ancho.id))) Lente.ancho = { id: ultra.deviceId, f: 0.5 };
    acomoda(); pinta();
  }
  async function abre(id) {
    const antes = _camLente;
    Lente.ocupada = true; Lente.sigue = true; acomoda();
    try {
      if (cameraRequest) await cameraRequest.promise.catch(() => {});
      _camLente = id;
      await startCamera('environment');
      return true;
    } catch (_) {
      _camLente = antes;
      if (!viva(pista())) await startCamera('environment').catch(cameraFailed);
      return false;
    } finally { Lente.ocupada = false; Lente.sigue = false; acomoda(); }
  }
  // gestos.js avisa a qué zoom se va: al cruzar 1× se cambia de cámara (nunca con una toma en marcha).
  function quiere(z) {
    pinta(z);
    const a = abierto();
    clearTimeout(Lente.pide);
    if (!a || a.modo !== 'lente') return;
    const toca = enAncho() ? z >= 0.995 : z < 0.97;
    if (!toca || grabando()) return;
    Lente.pide = setTimeout(async () => {
      if (Lente.ocupada || grabando() || flashPhotoPending || _photoBusy) { quiere(flipGestos.zoom().z); return; }
      await abre(enAncho() ? '' : Lente.ancho.id);
      quiere(flipGestos.zoom().z);                     // (mientras abría, los dedos siguieron)
    }, 120);
  }

  // ¿Esta otra cámara ve lo mismo que la principal, más chico? La vista de antes contra el centro de la de ahora, a
  // varias escalas. Devuelve cuánto abre (0,4 a 0,85) o 0.
  const ranuras = [{}, {}];
  const W = 36, H = 48;
  function vistazo(sw, sh, slot) { return _stillLuma(vid, (vid.videoWidth - sw) / 2, (vid.videoHeight - sh) / 2, sw, sh, W, H, slot); }
  const parecido = (a, b) => { let s = 0; for (let i = 0; i < a.data.length; i++) s += a.data[i] * b.data[i]; return a.dev > 1 && b.dev > 1 ? s / (a.dev * b.dev) : 0; };
  function cuantoAbre(ref) {
    const vw = vid.videoWidth, vh = vid.videoHeight, puntos = [];
    for (let f = 0.4; f <= 1.001; f += 0.025) puntos.push([f, parecido(ref, vistazo(vw * f, vh * f, ranuras[1]))]);
    const mejor = puntos.reduce((a, b) => (b[1] > a[1] ? b : a));
    return mejor[1] >= 0.6 && mejor[0] <= 0.85 ? +mejor[0].toFixed(2) : 0;
  }
  async function busca() {
    if (Lente.ocupada || grabando() || flashPhotoPending || _photoBusy) return null;
    const ref = vistazo(vid.videoWidth, vid.videoHeight, ranuras[0]);
    if (ref.dev / Math.sqrt(ref.data.length) < 8) { flipToast('Apunta a algo con luz y detalle para encontrar el gran angular.'); return null; }
    flipToast('Buscando el gran angular…', 2600);
    let abrio = 0;
    for (const d of Lente.otras.slice(0, 4)) {
      if (!await abre(d.deviceId)) continue;
      abrio++;
      let f = 0;
      for (let i = 0; i < 4 && !f; i++) { await espera(280); if (!viva(pista()) || document.hidden) return null; f = cuantoAbre(ref); }
      if (f) { Lente.ancho = { id: d.deviceId, f }; guarda(Lente.ancho); await mira(); return f; }
    }
    if (_camLente) await abre('');
    // (solo se da por perdido si se pudieron abrir y ninguna era)
    if (abrio) { Lente.no = true; guarda({ no: Date.now() }); }
    flipToast('Este teléfono no le presta su gran angular al navegador.', 3600);
    acomoda(); pinta();
    return null;
  }

  // ── La tecla de zoom ────────────────────────────────────────────────────────
  const dice = z => { const v = Math.abs(z - Math.round(z)) < 0.05 ? String(Math.round(z)) : z.toFixed(1); return v.replace(/^0\./, '.') + '×'; };
  let zVista = 1;
  function paradas() { const a = abierto(); return a ? [1, a.z, 2] : [1, 2]; }
  function siguiente() {
    const p = paradas(), i = p.findIndex(v => Math.abs(v - zVista) < 0.06);
    return p[(i + 1) % p.length];                        // (desde un zoom cualquiera, a 1×)
  }
  function pinta(z) {
    if (z != null) zVista = z;
    const t = dice(zVista), s = siguiente(), sp = zoomKey.firstElementChild;
    if (sp.textContent !== t) sp.textContent = t;
    const al = 'Zoom ' + t + '. Toca para ' + (s < 1 ? 'gran angular' : dice(s));
    if (zoomKey.getAttribute('aria-label') !== al) zoomKey.setAttribute('aria-label', al);
  }
  zoomKey.addEventListener('click', async () => {
    if (Lente.ocupada) return;
    const a = abierto(), s = siguiente();
    if (s < 1 && a && a.modo === 'buscar') { const f = await busca(); if (f) flipGestos.irA(f, true); return; }
    // (grabando con otra cámara no se cambia de lente: el gran angular se salta)
    flipGestos.irA(s < 1 && a && a.modo === 'lente' && grabando() && !enAncho() ? 2 : s);
  });

  // ── Cuándo ──────────────────────────────────────────────────────────────────
  function onTrack(t) {
    const caps = puede(t), frente = (ajustes(t).facingMode || (caps.facingMode || [])[0]) === 'user';
    Luz.hay = !!t && !frente && (caps.torch === true || !!(caps.torch && caps.torch.includes && caps.torch.includes(true)));
    // (al cambiar de lente la luz sigue como estaba; en cualquier otro cambio de cámara, apagada)
    if (Luz.on && (!Luz.hay || !Lente.sigue)) { Luz.on = false; Luz.turno++; }
    else if (Luz.on) ponLuz(true);
    pintaLuz(); acomoda();
    if (t) mira();
  }
  const pide = () => requestAnimationFrame(acomoda);
  new MutationObserver(pide).observe(body, { attributes: true, attributeFilter: ['class', 'data-tab', 'data-piel'] });
  acostado.addEventListener('change', pide);
  addEventListener('resize', pide);
  document.addEventListener('visibilitychange', () => { if (document.hidden && Luz.on) { Luz.on = false; Luz.turno++; pintaLuz(); } });

  window.flipLuz = { on: () => Luz.on, hay: () => Luz.hay, set: ponLuz };
  window.flipLente = { base, abierto, quiere, onTrack, busca, sigue: () => Lente.sigue,
    fijo: grabando, estado: () => ({ ancho: Lente.ancho && { ...Lente.ancho }, no: Lente.no, otras: Lente.otras.length, enAncho: enAncho(), ocupada: Lente.ocupada, base: base(), abierto: abierto() }) };

  const css = document.createElement('style');
  css.id = 'lentesEstilos';
  css.textContent = `
.cam-mando { flex: 0 0 44px; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 12px; display: grid; place-items: center; background: transparent; color: var(--ink, #20261A);
  font: 800 13px/1 var(--si-fuente, var(--font-ui, system-ui)); letter-spacing: -.03em; font-variant-numeric: tabular-nums; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.cam-mando[hidden] { display: none !important; }
.cam-mando svg { width: 21px; height: 21px; display: block; }
.cam-mando:active { transform: scale(.93); }
.cam-mando:disabled { opacity: .5; }
.cam-mando:focus-visible { outline: 2px solid currentColor; outline-offset: -3px; }
body[data-piel="interfaz"] .cam-mando { color: var(--si-tinta); }
#camLuzKey.is-on { background: #F2C14E; color: #15160F; }
#camLuzKey.is-on path { fill: currentColor; }
@media (orientation: landscape) and (max-height: 540px) {
  html body.camara-un-nivel #camDeck.nav-camera .deck-main .cam-mando { grid-column: 1; justify-self: center; align-self: center; }
  html body.camara-un-nivel #camDeck.nav-camera[data-mandos] .deck-main { grid-template-rows: repeat(6, minmax(0, 1fr)); }
  html body.camara-un-nivel #camDeck.nav-camera[data-mandos="luz zoom"] .deck-main { grid-template-rows: repeat(7, minmax(0, 1fr)); }
  html body.camara-un-nivel #camDeck.nav-camera .deck-main #camLuzKey { grid-row: 1; }
  html body.camara-un-nivel #camDeck.nav-camera .deck-main #camZoomKey { grid-row: -2; }
  html body.camara-un-nivel #camDeck.nav-camera[data-mandos^="luz"] .deck-main #deckGallery { grid-row: 2; }
  html body.camara-un-nivel #camDeck.nav-camera[data-mandos^="luz"] .deck-main #deckModeSwitch { grid-row: 3; }
  html body.camara-un-nivel #camDeck.nav-camera[data-mandos^="luz"] .deck-main #deckShutter { grid-row: 4; }
  html body.camara-un-nivel #camDeck.nav-camera[data-mandos^="luz"] .deck-main #deckAdjust { grid-row: 5; }
  html body.camara-un-nivel #camDeck.nav-camera[data-mandos^="luz"] .deck-main #deckFlip { grid-row: 6; }
}`;
  document.head.append(css);
  pintaLuz(); pinta(); acomoda();
  if (pista()) onTrack(pista());
})();
