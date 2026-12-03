// FLIP · CUERPO MANUAL de FILM: ISO a mano y velocidades rápidas, como en una cámara.
//
//   · ISO (AUTO · 25 · 50 · 100 · 200 · 400 · 800 · 1600 · 3200 · 6400, recortada al rango de la pista) y los
//     tiempos rápidos de VELOCIDAD (1/2000 … 1/15) solo existen donde la pista admite exposureMode 'manual' con
//     exposureTime e iso. Donde la pista no los publica, no hay perilla ISO y VELOCIDAD conserva sus
//     siete posiciones de siempre. No hay diafragma: el lente del teléfono tiene una sola abertura.
//   · Con ISO o un tiempo rápido fuera de AUTO, en FILM · FOTO, la pista queda en manual («el cuerpo en manual») y
//     el visor enseña esa exposición: lo que se ve es lo que sale.
//       – tiempo fijo e ISO en AUTO: un fotómetro propio busca el ISO que da la luz que medía el automático;
//       – ISO fijo y tiempo en AUTO: lo mismo con el tiempo, nunca más largo que un cuadro (1/30);
//       – los dos fijos: manual puro, sin corregir nada (oscuro o quemado, si así se puso).
//     El fotómetro mide la luz lineal de una miniatura del cuadro cada FOTOMETRO_CADA cuadros y solo corrige si se
//     aparta más de UMBRAL_EV en dos lecturas seguidas; tras cada orden espera LATENCIA_CUADROS (el sensor la aplica
//     varios cuadros después de resolverse) y afina hasta AFINADO_EV, con un tope de AFINADOS_MAX órdenes seguidas.
//     Si el mando libre llega al tope de su rango, ahí se queda.
//   · La luz objetivo es la que medía el automático justo antes de tomar el mando; se vuelve a medir cada vez que la
//     pista vuelve a continuo (los dos mandos en AUTO, o una salida).
//   · Nunca deja la cámara en manual: al salir de FILM, pasar a video, cambiar de cámara, ocultarse la página o
//     soltarse la pista, exposición continua y compensación 0. Al volver, se repone lo que marcan las perillas.
//   · Todas las órdenes van por la cola de flipCaptura; si una se cuelga, la pista se detiene (flipObturador.aplicar).
//   · Con el cuerpo en manual, PROTEGER y FLASH se apartan (captura.js, film-cuerpo.js) y la foto no prepara nada:
//     sale el cuadro de la pulsación, o la toma del sensor si su ficha dice que conservó el tiempo y el ISO.
// De fábrica (ISO en AUTO y VELOCIDAD en AUTO o en un tiempo lento) no corre nada.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const round = (v, d = 4) => (Number.isFinite(v) ? Number(v.toFixed(d)) : v);
  const input = $('filmIso'), label = $('vFilmIso');
  if (!input || !label) return;
  const row = input.closest('.film-ctrl-row');

  const ISOS = [25, 50, 100, 200, 400, 800, 1600, 3200, 6400];
  const RAPIDAS = [-2000, -1000, -500, -250, -125, -60, -30, -15];  // VELOCIDAD: −1000 = 1/1000 s (film.js)
  const UN_CUADRO = 10000 / 30;            // 1/30 s en unidades de exposureTime (100 µs)
  const FOTOMETRO_CADA = 3;                // una lectura cada tres cuadros
  const UMBRAL_EV = .2;                    // se corrige si dos lecturas seguidas se apartan más que esto
  const AFINADO_EV = .07;                  // tras una orden, se afina hasta aquí
  const AFINADOS_MAX = 3;                  // órdenes seguidas como mucho para afinar (sin bombeo)
  // La toma del sensor (takePhoto) solo adopta un tiempo nuevo cuando la pista entra al manual viniendo de continuo:
  // cambiado dentro del manual, el video lo sigue pero la toma conserva el de la entrada (el ISO sí lo sigue). Medido
  // en teléfono: hace falta al menos un cuarto de segundo en continuo. Por eso, cuando el tiempo cambia y la perilla
  // (o el fotómetro) ya se quedó quieta, el cuerpo «rebota»: continuo un instante y de vuelta a su par.
  const REBOTE_QUIETO = 700;               // ms sin cambios de tiempo antes de rebotar
  const REBOTE_CONTINUO = 350;             // ms en continuo
  const KEY = 'flip.film.iso';
  const latencia = () => window.flipObturador?.LATENCIA_CUADROS || 12;

  const S = {
    iso: 0, track: null, caps: null, fallo: false,
    en: false, tomando: null, turno: 0, objetivo: null, par: null,
    lazo: null, cuadro: 0, espera: 0, lecturas: [], afinando: 0, ultimaLuz: null,
    ordenes: 0, log: [], medidorMs: 0, ic: null, sensor: null, sensorInfo: null,
    tiempoToma: null, reboteT: 0, rebotando: null, rebotes: 0, desmentidas: 0,
  };
  try { const n = Number(localStorage.getItem(KEY)); S.iso = ISOS.includes(n) ? n : 0; } catch (_) {}
  const guardar = () => { try { localStorage.setItem(KEY, String(S.iso)); } catch (_) {} };

  // ── Lo que admite la pista ──────────────────────────────────────────────────
  const rango = r => ({ min: +r.min, max: +r.max, step: +r.step > 0 ? +r.step : 0 });
  const snap = (v, r) => clamp(r.step > 0 ? r.min + Math.round((v - r.min) / r.step) * r.step : v, r.min, r.max);
  function capsDe(track) {
    try {
      const c = (track?.readyState === 'live' && track.getCapabilities?.()) || {}, modos = c.exposureMode || [];
      if (!modos.includes('manual') || !modos.includes('continuous') || !(c.exposureTime?.max > c.exposureTime?.min) || !(c.iso?.max > c.iso?.min)) return null;
      return { tiempo: rango(c.exposureTime), iso: rango(c.iso), ec: !!c.exposureCompensation };
    } catch (_) { return null; }
  }
  const isos = () => (S.caps && !S.fallo ? ISOS.filter(v => v >= S.caps.iso.min && v <= S.caps.iso.max) : []);
  const rapidas = () => (S.caps && !S.fallo ? RAPIDAS.filter(c => 10000 / -c >= S.caps.tiempo.min && 10000 / -c <= S.caps.tiempo.max) : []);

  const enFilm = () => typeof camFamily !== 'undefined' && camFamily === 'FILM' && typeof activeTab !== 'undefined' && activeTab === 'cam' && !window.flipPortal?.active;
  const enFoto = () => enFilm() && typeof camMode !== 'undefined' && camMode === 'foto';
  // (el acumulador de la foto necesita texturas flotantes, como VELOCIDAD; solo se pregunta ya en FILM · FOTO)
  const flotante = () => !!window.flipFilm?.admiteHorquilla?.();
  const isoFijo = () => (isos().includes(S.iso) ? S.iso : 0);
  // (el tiempo, ya en la rejilla de la pista: comparado sin ajustar, cada pasada lo vería distinto del par puesto)
  const tiempoFijo = () => { const v = window.flipFilm?.settings().velocidad; return v < 0 && rapidas().includes(v) ? snap(10000 / -v, S.caps.tiempo) : 0; };
  const pistaViva = () => !!S.track && S.track.readyState === 'live' && typeof vid !== 'undefined' && vid.srcObject?.getVideoTracks?.()[0] === S.track;
  // El cuerpo en manual: ISO o un tiempo rápido puestos, en FILM · FOTO, con la página a la vista.
  const quiere = () => !S.fallo && (isoFijo() > 0 || tiempoFijo() > 0) && enFoto() && !document.hidden && pistaViva() && flotante();

  // ── El fotómetro: luz lineal media de una miniatura del cuadro, con la respuesta de la cámara de captura.js ──
  const lienzo = document.createElement('canvas');
  lienzo.width = 64; lienzo.height = 48;
  const lctx = lienzo.getContext('2d', { willReadFrequently: true });
  function medir(fuente) {
    const t0 = performance.now();
    lctx.drawImage(fuente, 0, 0, 64, 48);
    const d = lctx.getImageData(0, 0, 64, 48).data, lut = window.flipCaptura.crf();
    let suma = 0;
    for (let i = 0; i < d.length; i += 4) suma += .2126 * lut[d[i]] + .7152 * lut[d[i + 1]] + .0722 * lut[d[i + 2]];
    S.medidorMs += (performance.now() - t0 - S.medidorMs) * (S.medidorMs ? .15 : 1);
    return suma / (d.length / 4);
  }
  // De dónde se mide: en Android, de la copia reducida del cuadro que sensor.js ya hace para el visor (allí llevar el
  // elemento de video a un lienzo cuesta 20–30 ms por cuadro); si no hay copia reciente, del video.
  const fuente = () => { const copia = typeof flipSensor !== 'undefined' ? flipSensor.current(vid, 120) : null; return copia?.canvas || vid; };
  const cuadroNuevo = (v, ms) => new Promise(ok => {
    if (!(ms > 0)) { ok(false); return; }
    const nativo = typeof v.requestVideoFrameCallback === 'function';
    let h;
    const t = setTimeout(() => { if (nativo) v.cancelVideoFrameCallback(h); else cancelAnimationFrame(h); ok(false); }, ms);
    h = nativo ? v.requestVideoFrameCallback(() => { clearTimeout(t); ok(true); }) : requestAnimationFrame(() => { clearTimeout(t); ok(true); });
  });
  // La luz del automático: tres lecturas seguidas (una cada dos cuadros) que no se apartan más de un 3 %.
  async function medirEstable(vigente) {
    const v = vid, fin = performance.now() + 1500, vistas = [];
    let n = 0, ultima = null;
    while (vigente() && performance.now() < fin) {
      if (!await cuadroNuevo(v, fin - performance.now()) || !vigente()) continue;
      if (++n % 2) continue;
      ultima = medir(fuente());
      vistas.push(ultima);
      if (vistas.length > 3) vistas.shift();
      const orden = vistas.slice().sort((a, b) => a - b);
      if (orden.length === 3 && orden[2] - orden[0] <= .03 * Math.max(orden[2], 1e-4)) return orden[1];
    }
    return vigente() ? ultima : null;
  }

  // ── Órdenes a la pista (todas por la cola de flipCaptura) ────────────────────
  function enviar(track, ajuste, motivo) {
    const turno = S.turno;
    S.par = { exposureTime: ajuste.exposureTime, iso: ajuste.iso };
    if (motivo === 'tomar' || motivo === 'rebote') S.tiempoToma = ajuste.exposureTime;
    else if (ajuste.exposureTime !== S.tiempoToma) programarRebote();
    S.ordenes++;
    S.log.push({ t: Math.round(performance.now()), exposureTime: round(ajuste.exposureTime, 3), iso: round(ajuste.iso, 1), motivo, luz: round(S.ultimaLuz ?? NaN, 5) });
    if (S.log.length > 60) S.log.shift();
    S.espera = S.cuadro + latencia();
    S.lecturas = [];
    return window.flipCaptura.ordenar(track, async () => {
      if (turno !== S.turno || track !== S.track || track.readyState !== 'live') return false;
      return window.flipObturador.aplicar(track, ajuste);
    }).then(ok => {
      if (!ok && turno === S.turno && track === S.track && track.readyState === 'live') dudar(track, turno);
      return ok;
    });
  }
  // Hay pistas que publican tarde lo que ya aplicaron: antes de dar el manual por rechazado se vuelve a mirar, pasados
  // los cuadros que tarda el sensor, si la pista ya dice tener el par vigente.
  function dudar(track, turno) {
    setTimeout(() => {
      if (turno !== S.turno || track !== S.track || track.readyState !== 'live' || !S.par) return;
      let puesto = false;
      try { puesto = window.flipObturador.ajusteAplicado(track.getSettings(), { exposureMode: 'manual', ...S.par }); } catch (_) {}
      if (!puesto) fallar();
    }, 700);
  }
  function programarRebote(ms = REBOTE_QUIETO) {
    clearTimeout(S.reboteT);
    S.reboteT = setTimeout(rebotar, ms);
  }
  function rebotar() {
    const track = S.track, turno = S.turno;
    if (!S.en || !S.par || !track || S.rebotando || S.sensor === 'no' || S.par.exposureTime === S.tiempoToma) return;
    // (se espera a que el fotómetro termine de afinar y a que no haya una foto en curso)
    if (S.afinando || window.flipObturador?.ocupado()) { programarRebote(400); return; }
    const vigente = () => turno === S.turno && track === S.track && track.readyState === 'live' && S.en;
    S.espera = S.cuadro + 3 * latencia();   // el fotómetro no lee los cuadros del automático
    S.lecturas = [];
    S.rebotes++;
    S.log.push({ t: Math.round(performance.now()), exposureMode: 'continuous', motivo: 'rebote' });
    const tarea = S.rebotando = (async () => {
      const ok = await window.flipCaptura.ordenar(track, async () => vigente() && window.flipObturador.aplicar(track, { exposureMode: 'continuous' }));
      if (!ok || !vigente()) return;
      await new Promise(listo => setTimeout(listo, REBOTE_CONTINUO));
      if (!vigente() || !S.par) return;
      await enviar(track, { exposureMode: 'manual', ...S.par }, 'rebote');
      // (el sensor aplica el par unos cuadros después: hasta entonces el video todavía enseña el automático)
      await new Promise(listo => setTimeout(listo, latencia() * 34));
    })().catch(() => {}).finally(() => { if (S.rebotando === tarea) S.rebotando = null; });
  }
  // Una pista que rechaza el manual queda como la de un teléfono sin soporte: sin ISO ni tiempos rápidos.
  function fallar() {
    S.fallo = true;
    soltar();
    window.flipObturador?.syncUI();
    syncUI();
  }
  // El primer par. Lo que publica la pista solo propone el punto de partida: la luz se iguala midiéndola.
  function primerPar(track) {
    const c = S.caps, s = track.getSettings?.() || {}, t = tiempoFijo(), i = isoFijo();
    const producto = s.exposureTime > 0 && s.iso > 0 ? s.exposureTime * s.iso : null;
    let tiempo = t || (producto && i ? producto / i : UN_CUADRO / 2);
    let iso = i || (producto && t ? producto / t : 400);
    if (!t) tiempo = Math.min(tiempo, UN_CUADRO);
    return { exposureMode: 'manual', exposureTime: snap(tiempo, c.tiempo), iso: snap(iso, c.iso) };
  }
  // Un mando fijo cambió con el cuerpo ya en manual: el libre se mueve en proporción para guardar la luz.
  function ajustarFijos() {
    const t = tiempoFijo(), i = isoFijo() && snap(isoFijo(), S.caps.iso), p = S.par;
    if (!p || !S.track) return;
    let tiempo = t || p.exposureTime, iso = i || p.iso;
    if (!t && i && i !== p.iso) tiempo = p.exposureTime * p.iso / i;
    if (!i && t && t !== p.exposureTime) iso = p.iso * p.exposureTime / t;
    if (!t) tiempo = Math.min(tiempo, UN_CUADRO);
    tiempo = snap(tiempo, S.caps.tiempo); iso = snap(iso, S.caps.iso);
    if (tiempo === p.exposureTime && iso === p.iso) return;
    S.afinando = t && i ? 0 : AFINADOS_MAX;
    enviar(S.track, { exposureMode: 'manual', exposureTime: tiempo, iso }, 'perilla');
  }

  function tomar() {
    const track = S.track, turno = ++S.turno;
    const vigente = () => turno === S.turno && track === S.track && quiere();
    const tarea = S.tomando = (async () => {
      if (S.objetivo == null) {
        const luz = await medirEstable(vigente);
        if (!vigente()) return;
        if (luz == null) { setTimeout(sync, 400); return; }
        S.objetivo = luz;
      }
      S.en = true;
      S.afinando = isoFijo() && tiempoFijo() ? 0 : AFINADOS_MAX;   // (con los dos fijos no hay nada que afinar)
      enviar(track, primerPar(track), 'tomar');
      arrancarFotometro();
    })().catch(() => {}).finally(() => { if (S.tomando === tarea) S.tomando = null; });
    return tarea;
  }
  function soltar() {
    const track = S.track, estaba = S.en || !!S.tomando;
    S.turno++;
    S.en = false; S.tomando = null; S.objetivo = null; S.par = null; S.lecturas = [];
    clearTimeout(S.reboteT); S.tiempoToma = null; S.rebotando = null;
    pararFotometro();
    if (!estaba || !track || track.readyState !== 'live') return null;
    const ajuste = { exposureMode: 'continuous' };
    if (S.caps?.ec) ajuste.exposureCompensation = 0;
    S.log.push({ t: Math.round(performance.now()), exposureMode: 'continuous', motivo: 'soltar' });
    return window.flipCaptura.ordenar(track, async () => {
      if (track.readyState === 'live' && !await window.flipObturador.aplicar(track, ajuste)) track.stop();
    });
  }

  // ── El lazo del fotómetro (solo con un mando libre) ──────────────────────────
  function arrancarFotometro() {
    if (S.lazo != null || !S.en || (isoFijo() && tiempoFijo())) return;
    const v = vid;
    if (typeof v.requestVideoFrameCallback !== 'function') return;
    const tick = () => {
      S.lazo = null;
      if (!S.en || v.srcObject?.getVideoTracks?.()[0] !== S.track || (isoFijo() && tiempoFijo())) return;
      S.lazo = v.requestVideoFrameCallback(tick);
      S.cuadro++;
      if (S.cuadro < S.espera || window.flipObturador?.ocupado() || (S.cuadro - S.espera) % FOTOMETRO_CADA) return;
      lectura(medir(fuente()));
    };
    S.lazo = v.requestVideoFrameCallback(tick);
  }
  function pararFotometro() {
    if (S.lazo != null && typeof vid !== 'undefined') try { vid.cancelVideoFrameCallback(S.lazo); } catch (_) {}
    S.lazo = null;
  }
  function lectura(luz) {
    S.ultimaLuz = luz;
    const libre = !tiempoFijo() ? 'tiempo' : !isoFijo() ? 'iso' : null;
    if (!libre || S.objetivo == null || !S.par) return;
    const r = Math.log2(Math.max(S.objetivo, 1e-6) / Math.max(luz, 1e-6));
    S.lecturas.push(r);
    if (S.lecturas.length > 2) S.lecturas.shift();
    if (S.lecturas.length < 2) return;
    const [a, b] = S.lecturas, umbral = S.afinando ? AFINADO_EV : UMBRAL_EV;
    if (!(Math.abs(a) > umbral && Math.abs(b) > umbral && Math.sign(a) === Math.sign(b))) {
      if (S.afinando && Math.abs(a) <= AFINADO_EV && Math.abs(b) <= AFINADO_EV) S.afinando = 0;
      return;
    }
    const k = 2 ** clamp((a + b) / 2, -3, 3), p = S.par;
    let { exposureTime: tiempo, iso } = p;
    if (libre === 'iso') iso = snap(iso * k, S.caps.iso);
    else tiempo = snap(Math.min(tiempo * k, UN_CUADRO), S.caps.tiempo);
    S.lecturas = [];
    if (tiempo === p.exposureTime && iso === p.iso) { S.afinando = 0; return; }   // en el tope: ahí se queda
    S.afinando = S.afinando ? S.afinando - 1 : AFINADOS_MAX;
    enviar(S.track, { exposureMode: 'manual', exposureTime: tiempo, iso }, 'fotometro');
  }

  // ── La toma del sensor (foto con el cuerpo en manual) ────────────────────────
  const conPlazo = (promesa, ms) => {
    let t;
    return Promise.race([promesa, new Promise((_, no) => { t = setTimeout(() => no(new DOMException('La toma tardó de más', 'TimeoutError')), ms); })])
      .finally(() => clearTimeout(t));
  };
  // Tiempo de exposición e ISO de la ficha EXIF de un JPEG (lo que la cámara dice que usó).
  async function leerExif(blob) {
    try {
      const b = new DataView(await blob.slice(0, 1 << 17).arrayBuffer());
      if (b.getUint16(0) !== 0xFFD8) return null;
      for (let p = 2; p + 10 <= b.byteLength;) {
        const marca = b.getUint16(p), largo = b.getUint16(p + 2);
        if ((marca & 0xFF00) !== 0xFF00 || marca === 0xFFDA) return null;
        if (marca === 0xFFE1 && b.getUint32(p + 4) === 0x45786966 && b.getUint16(p + 8) === 0) {
          const t0 = p + 10, le = b.getUint16(t0) === 0x4949;
          const u16 = o => b.getUint16(t0 + o, le), u32 = o => b.getUint32(t0 + o, le);
          const entradas = (ifd, fn) => { for (let i = 0, n = u16(ifd); i < n; i++) fn(ifd + 2 + 12 * i); };
          let sub = null, tiempo = null, iso = null;
          entradas(u32(4), e => { if (u16(e) === 0x8769) sub = u32(e + 8); });
          if (sub == null) return null;
          entradas(sub, e => {
            const tag = u16(e), tipo = u16(e + 2);
            if (tag === 0x829A && tipo === 5) { const o = u32(e + 8), den = u32(o + 4); if (den) tiempo = u32(o) / den; }
            if (tag === 0x8827) iso = tipo === 3 ? u16(e + 8) : u32(e + 8);
          });
          return tiempo ? { tiempo, iso } : null;
        }
        p += 2 + largo;
      }
    } catch (_) {}
    return null;
  }
  // Pide la toma completa. Solo vale si su ficha dice que conservó el tiempo y el ISO pedidos (±0,15 pasos): si no
  // lo dice o no los conservó, esa pista ya no la pide (la foto sale del cuadro de la pulsación, sin esperar).
  async function tomaSensor(ctx, track, pedido) {
    S.sensorInfo = null;
    if (S.sensor === 'no' || typeof ImageCapture !== 'function' || !ctx?.matchFraming || !pedido || track !== S.track) return null;
    // (la toma saldría con el tiempo de la entrada al manual, no con el puesto: mientras no rebote, vale el cuadro del video)
    if (pedido.exposureTime !== S.tiempoToma) { S.sensorInfo = { pendiente: true }; programarRebote(); return null; }
    const t0 = performance.now();
    let bmp = null;
    try {
      if (!S.ic || S.ic.track !== track) {
        const cap = new ImageCapture(track);
        let ajustes = null;
        try {
          const pc = typeof cap.getPhotoCapabilities === 'function' ? await conPlazo(cap.getPhotoCapabilities(), 450) : null;
          if (pc) {
            ajustes = {};
            if (Array.isArray(pc.fillLightMode) && pc.fillLightMode.includes('off')) ajustes.fillLightMode = 'off';
            if (pc.imageWidth?.max) ajustes.imageWidth = pc.imageWidth.max;
            if (pc.imageHeight?.max) ajustes.imageHeight = pc.imageHeight.max;
            if (!Object.keys(ajustes).length) ajustes = null;
          }
        } catch (_) { ajustes = null; }
        S.ic = { track, cap, ajustes };
      }
      let blob = null;
      if (S.ic.ajustes) {
        try { blob = await conPlazo(S.ic.cap.takePhoto(S.ic.ajustes), 3500); }
        catch (error) { if (error.name === 'TimeoutError') throw error; S.ic.ajustes = null; }
      }
      if (!blob) blob = await conPlazo(S.ic.cap.takePhoto(), 3500);
      const ms = performance.now() - t0;
      if (!blob?.size || track.readyState !== 'live') return null;
      const exif = await leerExif(blob);
      const cerca = (x, y) => x > 0 && y > 0 && Math.abs(Math.log2(x / y)) <= .15;
      const conserva = !!exif && cerca(exif.tiempo * 10000, pedido.exposureTime) && (exif.iso == null || cerca(exif.iso, pedido.iso));
      S.sensorInfo = { exif, conserva, ms: Math.round(ms) };
      if (!conserva) {
        // La ficha desmiente el par: se vuelve a entrar al manual. A la segunda seguida, esta pista ya no pide la toma.
        if (++S.desmentidas >= 2) S.sensor = 'no';
        else { S.tiempoToma = null; programarRebote(); }
        return null;
      }
      S.sensor = 'si'; S.desmentidas = 0;
      bmp = await createImageBitmap(blob);
      if (ctx.shot) ctx.shot.toma = [bmp.width, bmp.height];
      let fit = ctx.matchFraming(bmp, ctx.video);
      // Una toma oscura o muy movida no casa con el visor: se conserva con el recorte central y las proporciones del video.
      if (!fit || fit.score < .5) {
        S.sensorInfo.encuadre = fit ? round(fit.score, 2) : null;
        const v = ctx.video, sw = Math.min(bmp.width, bmp.height * v.videoWidth / v.videoHeight), sh = sw * v.videoHeight / v.videoWidth;
        fit = { sx: (bmp.width - sw) / 2, sy: (bmp.height - sh) / 2, sw, sh };
      }
      const k = Math.min(1, 4096 / Math.max(fit.sw, fit.sh)), w = Math.max(2, Math.round(fit.sw * k)), h = Math.max(2, Math.round(fit.sh * k));
      const canvas = _photoCanvas(w, h, ctx.shot);
      const cx = canvas.getContext('2d');
      cx.imageSmoothingEnabled = true;
      try { cx.imageSmoothingQuality = 'high'; } catch (_) {}
      cx.drawImage(bmp, fit.sx, fit.sy, fit.sw, fit.sh, 0, 0, canvas.width, canvas.height);
      return { source: canvas, srcW: canvas.width, srcH: canvas.height, exif, ms, luz: medir(canvas) };
    } catch (error) {
      S.sensorInfo = { error: String(error?.message || error).slice(0, 80), ms: Math.round(performance.now() - t0) };
      return null;
    } finally { bmp?.close(); }
  }

  // ── Perilla ISO y estado de la consola ───────────────────────────────────────
  let claveUI = '';
  function syncUI() {
    const lista = isos(), ver = enFoto() && flotante() && lista.length > 0;
    const iso = isoFijo(), texto = iso ? String(iso) : 'AUTO', orden = [0, ...lista].join(',');
    if (input.dataset.orden !== orden) { input.dataset.orden = orden; input.min = '0'; input.max = String(Math.max(0, ...lista)); }
    if (+input.value !== iso) input.value = String(iso);
    if (label.textContent !== texto) label.textContent = texto;
    if (row.hidden !== !ver) row.hidden = !ver;
    input.setAttribute('aria-valuetext', texto);
    window.flipConsole?.knob('filmIso')?.setAttribute('aria-valuetext', texto);
    const clave = [orden, iso, ver, quiere(), rapidas().join(',')].join('|');
    if (clave === claveUI) return;
    claveUI = clave;
    window.flipCaptura?.syncUI();
    window.flipFilmCuerpo?.syncUI?.();
    window.flipConsole?.sync?.();
  }
  function sync() {
    const quiero = quiere();
    // (PROTEGER se apaga antes de tomar el mando: su vuelta a 0 entra en la cola antes que el par manual)
    if (quiero && window.flipCaptura?.state().proteger) window.flipCaptura.set({ proteger: false });
    if (quiero) {
      if (S.en) { ajustarFijos(); arrancarFotometro(); }
      else if (!S.tomando) tomar();
    } else if (S.en || S.tomando) soltar();
    syncUI();
  }

  // ── Ciclo de vida (lo llaman flipObturador.onTrack / onRelease / onCamState / desactivar) ─────────────
  function onTrack(track) {
    if (track === S.track) { sync(); return; }
    if (S.track) onRelease(S.track);
    Object.assign(S, { track: track || null, caps: capsDe(track), fallo: false, en: false, tomando: null, objetivo: null,
      par: null, lecturas: [], ic: null, sensor: null, sensorInfo: null, tiempoToma: null, rebotando: null, desmentidas: 0 });
    window.flipObturador?.syncUI();
    sync();
  }
  function onRelease(track) {
    if (!track || track !== S.track) return null;
    const vuelta = soltar();
    S.track = S.caps = S.ic = null;
    syncUI();
    return vuelta;
  }
  // (el obturador lento, al cerrar: con el cuerpo en manual la pista vuelve a su par)
  const retoma = track => track === S.track && quiere();
  function reponer(track) {
    if (!retoma(track)) return null;
    if (!S.en || !S.par) return tomar();
    S.afinando = isoFijo() && tiempoFijo() ? 0 : AFINADOS_MAX;
    return enviar(track, { exposureMode: 'manual', ...S.par }, 'reponer');
  }

  input.addEventListener('input', () => {
    if (typeof camFamily !== 'undefined' && camFamily === 'CLON') return;
    const v = Math.round(+input.value) || 0;
    S.iso = ISOS.includes(v) ? v : 0;
    guardar();
    sync();
  });
  $('filmVelocidad')?.addEventListener('input', () => sync());
  document.addEventListener('visibilitychange', () => sync(), true);
  addEventListener('pagehide', () => { soltar(); syncUI(); });

  window.flipManual = {
    rapidas, isos, activo: quiere, isoFijo, tiempoFijo, sync, onTrack, onRelease, retoma, reponer, tomaSensor, leerExif,
    luz: () => medir(fuente()),
    asentado: () => S.rebotando,
    par: () => (S.par ? { ...S.par } : null),
    objetivo: () => (S.objetivo == null ? null : round(S.objetivo, 5)),
    // (pruebas y el guion del teléfono)
    set(opts = {}) {
      if (opts.iso != null) { const v = Math.round(+opts.iso) || 0; S.iso = ISOS.includes(v) ? v : 0; guardar(); }
      if (opts.velocidad != null) window.flipFilm.set({ velocidad: opts.velocidad });
      sync();
      return this.state();
    },
    state: () => ({
      soporte: !!S.caps && !S.fallo, caps: S.caps ? JSON.parse(JSON.stringify(S.caps)) : null, iso: S.iso,
      isoFijo: isoFijo(), tiempoFijo: round(tiempoFijo(), 3), activo: quiere(), enManual: S.en, tomando: !!S.tomando,
      objetivo: S.objetivo == null ? null : round(S.objetivo, 5), luz: S.ultimaLuz == null ? null : round(S.ultimaLuz, 5),
      par: S.par ? { ...S.par } : null, ordenes: S.ordenes, log: S.log.slice(), afinando: S.afinando,
      sensor: S.sensorInfo ? JSON.parse(JSON.stringify(S.sensorInfo)) : null, tomaSensor: S.sensor, medidorMs: round(S.medidorMs, 3),
      tiempoToma: S.tiempoToma, rebotes: S.rebotes, rebotando: !!S.rebotando,
    }),
  };
  syncUI();
})();
