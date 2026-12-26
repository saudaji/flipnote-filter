'use strict';
// FONDO DE VIDEO (pieza V de ESTUDIO único · CONTRATO §7 · ENGANCHES §1, §4, §5 y §6).
//   · FONDO › FOTO acepta también un video del aparato. El archivo se guarda tal cual en flip-estudio2/fotos y la pieza
//     lo lleva como fondo de imagen con `medio:'video'` (campo AÑADIDO: un fondo sin él es una foto, como siempre). El
//     encuadre (mover y escalar el fondo) es el de la foto: Dibujo lo lee de Dibujo.fotos, donde el video se registra.
//   · Mientras se edita, el video corre en bucle y sin sonido BAJO las capas, con Lienzo.api.latido: cada cuadro es su
//     cuadro y encima las capas ya dibujadas en una hoja aparte (se rehacen solo si la pieza cambió o si se mueven), a la
//     medida de la vista. Se suelta al salir del proyecto, al quitar el fondo y, mientras la página está oculta, se para.
//   · SACAR (Carrete.registraSalida) graba la pieza entera en tiempo real con el sonido del video, a su duración (tope
//     120 s), y la manda al carrete junto con el PNG del cuadro a la vista. Se ve el avance y se puede cancelar: no queda
//     nada.
//   · Las tomas del carrete de FLIP son una fuente más (registraFuente): fotos en FOTO; fotos y videos en FONDO › FOTO.
// Globales que deja: Fondo.video(fotoId) (la entrada por contrato), Fondo.archivo(file) (un video del aparato, lo pasa
// estudio.js · ingest) y VideoFondo (su estado, para las pruebas). De estudio.js usa: state, photo, editorDirty,
// exporting, saved, checkpoint, drawRail, info, resizeArt, status, ocultaAviso, relojAviso, proyectos, cola, hazMini.
(() => {
  const D = Dibujo, P = flipProyectos;
  const TOPE = 120, CPS = 30, LLAVE_LATIDO = 'video-fondo';
  const cuenta = { capas: 0, cuadros: 0 };
  const par = n => Math.max(2, Math.round(n / 2) * 2);
  const mmss = s => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const abortado = () => Object.assign(new Error('cancelado'), { name: 'AbortError' });
  const cupo = err => /quota/i.test(String(err?.name || '') + ' ' + String(err?.message || ''));
  const formatoPara = a => D.formatoPara(a);
  // EL CORTE (campos AÑADIDOS del fondo; sin ellos, el video entero, a su paso y con su sonido): tramo [desde, hasta] en
  // segundos del archivo, vel (0.25 a 4) y mudo (sale sin sonido). El archivo no se toca.
  function corteDe(f, dur) {
    const t = Array.isArray(f?.tramo) ? f.tramo : [0, dur], a = Math.max(0, Math.min(+t[0] || 0, Math.max(0, dur - .1))), b = Math.min(dur || +t[1] || 0, Math.max(a + .1, +t[1] || dur));
    return { a, b, vel: Math.max(.25, Math.min(4, +f?.vel || 1)), entero: a <= .01 && b >= dur - .01 };
  }
  // (en la vista: el bucle va de un lado al otro del corte)
  function cuidaCorte() {
    const f = state.doc?.fondo, el = vivo?.el; if (!el || !vivo.cuadro || !esVideo(f) || !vivo.dur || exporting) return;
    const c = corteDe(f, vivo.dur); if (el.playbackRate !== c.vel) el.playbackRate = c.vel;
    if (!vivo.arrastra && !el.seeking && (el.currentTime < c.a - .12 || el.currentTime >= c.b - .02 && !c.entero)) el.currentTime = c.a;
  }
  const esVideo = f => !!f && f.tipo === 'imagen' && f.medio === 'video' && typeof f.fotoId === 'string' && !!f.fotoId;

  // ── LOS ELEMENTOS DE VIDEO ───────────────────────────────────────────────────────────────────────────────────────
  // (van en la página, en una caja de 2 px que no se ve: hay navegadores que no decodifican un video suelto)
  const caja = document.createElement('div');
  caja.id = 'videoFuente'; caja.setAttribute('aria-hidden', 'true');
  caja.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:0;pointer-events:none;z-index:-1';
  document.body.append(caja);
  function nuevoVideo(blob, sonido = false) {
    const el = document.createElement('video');
    el.muted = !sonido; el.defaultMuted = !sonido; el.playsInline = true; el.setAttribute('playsinline', ''); el.preload = 'auto';
    el.style.cssText = 'width:2px;height:2px';
    el.__url = URL.createObjectURL(blob); el.src = el.__url;
    caja.append(el);
    return el;
  }
  function sueltaVideo(el) {
    if (!el) return;
    try { el.pause(); } catch (_) {}
    el.removeAttribute('src'); try { el.load(); } catch (_) {}
    if (el.__url) URL.revokeObjectURL(el.__url);
    el.remove();
  }
  const espera = (el, evento, ms) => new Promise((ok, no) => {
    if (el.error) { no(el.error); return; }
    let reloj = 0;
    const fin = (f, v) => { clearTimeout(reloj); el.removeEventListener(evento, si); el.removeEventListener('error', mal); f(v); };
    const si = () => fin(ok, true), mal = () => fin(no, el.error || new Error('video'));
    el.addEventListener(evento, si); el.addEventListener('error', mal);
    reloj = setTimeout(() => fin(no, new Error('el video no responde')), ms);
  });
  async function metadatos(el, ms = 12000) {
    if (el.readyState < 1) await espera(el, 'loadedmetadata', ms);
    if (!el.videoWidth || !el.videoHeight) throw new Error('sin imagen');
    el.width = el.videoWidth; el.height = el.videoHeight;   // (Dibujo y el encuadre leen naturalWidth || width)
    return { w: el.videoWidth, h: el.videoHeight, dur: Number.isFinite(el.duration) ? el.duration : 0 };
  }
  async function primerCuadro(el, ms = 12000) {
    if (el.readyState >= 2) return;
    const llega = espera(el, 'loadeddata', ms);
    el.play().catch(() => {});   // (hay navegadores que no bajan nada hasta que el video corre: callado, sin sonido)
    await llega;
  }
  // La duración. Un WebM de un grabador no la declara: se busca el final y se vuelve al principio.
  async function duracion(el) {
    if (Number.isFinite(el.duration) && el.duration > 0) return el.duration;
    try { el.currentTime = 1e101; await espera(el, 'seeked', 4000); } catch (_) {}
    const d = el.duration;
    try { el.currentTime = 0; await espera(el, 'seeked', 4000); } catch (_) {}
    return Number.isFinite(d) && d > 0 ? d : 0;
  }
  // ¿Cabe en el aparato? (lo que el navegador dice que queda, con margen; si no lo dice, se intenta)
  async function cabe(bytes) {
    try { const e = await navigator.storage?.estimate?.(); if (e && Number.isFinite(e.quota) && Number.isFinite(e.usage)) return e.quota - e.usage > bytes * 1.1 + 8e6; } catch (_) {}
    return true;
  }

  // ── EL AVISO (el mismo renglón de estudio.js: entre la pieza y la banda) ─────────────────────────────────────────
  function avisa(texto, ms = 4000) {
    if (state.view !== 'editor') return;
    const a = document.getElementById('aviso'), s = document.createElement('span');
    s.textContent = texto; a.replaceChildren(s); a.hidden = false;
    document.body.classList.add('con-aviso'); clearTimeout(relojAviso); relojAviso = setTimeout(ocultaAviso, ms);
    document.getElementById('status').textContent = texto;
  }
  const avisaLargo = dur => { if (dur > TOPE + .5) avisa('VIDEO DE ' + mmss(dur) + ' · SALEN ' + mmss(TOPE)); };

  // ── EL VIDEO QUE SE VE ───────────────────────────────────────────────────────────────────────────────────────────
  // vivo: {fotoId, el, cuadro (ya hay un cuadro que dibujar), pausa (la tecla), sonido (la tecla), dur}
  let vivo = null;
  const quiere = () => { try { return state.view === 'editor' && esVideo(state.doc?.fondo) ? state.doc.fondo.fotoId : null; } catch (_) { return null; } };
  function sincroniza() {
    try {
      const id = quiere();
      if ((vivo?.fotoId || null) !== id) { suelta(); if (id) abre(id); }
      if (!vivo) return;
      cuidaCorte();
      const corre = !!vivo.el && vivo.cuadro && !vivo.pausa && !vivo.arrastra && !document.hidden && !exporting && !Gestos.tomado();
      // (con una herramienta tomada —el pincel— lo de abajo queda quieto en su hoja: el video espera)
      if (vivo.el) {
        vivo.el.muted = !(vivo.sonido && corre);
        if (corre && vivo.el.paused) vivo.el.play().catch(() => { if (!vivo?.el) return; vivo.el.muted = true; vivo.sonido = false; vivo.el.play().catch(() => {}); });
        else if (!corre && !vivo.el.paused) vivo.el.pause();
      }
      Lienzo.api.latido(LLAVE_LATIDO, corre ? CPS : 0);
    } catch (err) { console.error(err); }
  }
  async function abre(id) {
    const yo = vivo = { fotoId: id, el: null, cuadro: false, pausa: false, sonido: false, dur: 0 };
    hojaLista = false;
    let blob = null;
    try { blob = await P.foto(id); } catch (_) {}
    if (vivo !== yo) return;
    if (!blob) { status('NO SE ENCONTRÓ EL VIDEO'); return; }
    const el = yo.el = nuevoVideo(blob); el.loop = true;
    try {
      yo.dur = (await metadatos(el)).dur;
      await primerCuadro(el);
      if (vivo !== yo) return;
      if (!yo.dur) yo.dur = await duracion(el);
      yo.cuadro = true; D.fotos.set(id, el); editorDirty = true;
      miniDelVideo(yo);
      sincroniza();
      if (Banda.modo() === 'fondo' || panel === 'corte' || matchMedia('(min-width:821px)').matches) drawRail();   // (la fila de VIDEO enseña su duración)
    } catch (err) {
      if (vivo !== yo) return;
      console.error(err);
      sueltaVideo(el); yo.el = null;
      status('NO SE PUDO LEER EL VIDEO');
    }
  }
  function suelta() {
    const v = vivo; vivo = null; hojaLista = false;
    try { Lienzo.api.latido(LLAVE_LATIDO, 0); } catch (_) {}
    if (!v) return;
    if (v.el && D.fotos.get(v.fotoId) === v.el) D.fotos.delete(v.fotoId);
    sueltaVideo(v.el);
    hoja.width = 0; hoja.height = 0;
  }
  // La miniatura del proyecto en la portada: un cuadro del video. La primera vez que el video da un cuadro se rehace la
  // del registro guardado (en la cola de guardar de estudio.js, sin tocar su fecha); si aún no se guardó con el video,
  // la hará el próximo guardado, que ya lo encuentra.
  const minisHechas = new Set();
  function miniDelVideo(v) {
    const id = state.id, clave = id + '|' + v.fotoId;
    if (!id || minisHechas.has(clave)) return;
    const rec = proyectos.get(id);
    if (!rec || rec.doc?.fondo?.fotoId !== v.fotoId) return;
    minisHechas.add(clave);
    cola = cola.then(async () => {
      const r = proyectos.get(id);
      if (!r || r.doc?.fondo?.fotoId !== v.fotoId || vivo !== v || !v.cuadro) return;
      r.mini = await hazMini(r.doc, photo);
      await P.guarda(r);
    }).catch(err => console.error(err));
  }

  // ── PINTAR LA VISTA: el cuadro del video y encima las capas ya dibujadas (gestos.js · Gestos.pintor) ───────────────
  const hoja = document.createElement('canvas');
  hoja.__capa = 'video:capas'; hoja.__vista = true; hoja.__fantasmas = true;
  let hojaLista = false, hojaMs = -1e9;
  function pintaFondo(x, d, el, w, h) {
    x.fillStyle = D.paletteOf(d)[1]; x.fillRect(0, 0, w, h);
    if (el && el.readyState >= 2 && el.videoWidth) {
      const v = D.encuadre(d.fondo, el.videoWidth, el.videoHeight, w, h);
      if (!D.ajusta?.(x, el, v.sx, v.sy, v.sw, v.sh, 0, 0, w, h, d.fondo.ajustes)) x.drawImage(el, v.sx, v.sy, v.sw, v.sh, 0, 0, w, h);   // (a la medida de la vista, nunca a la del archivo)
    }
  }
  function pintaVista(art, t) {
    const d = state.doc, f = d?.fondo;
    cuidaCorte();
    // (REVELAR pasa la película por la pieza entera, fondo incluido: esa se dibuja entera, como siempre)
    if (!vivo?.cuadro || !vivo.el || !esVideo(f) || f.fotoId !== vivo.fotoId || d.style?.revelado && !D.antes) return false;
    const w = art.width, h = art.height, ahora = performance.now();
    if (editorDirty || !hojaLista || hoja.width !== w || hoja.height !== h || (D.seMueve(d) && ahora - hojaMs >= 83)) {
      if (hoja.width !== w || hoja.height !== h) { hoja.width = w; hoja.height = h; }
      D.draw(hoja, d, photo, t, null, null, { base: false, acabado: false });   // (los adornos y las capas, sin el fondo)
      hojaLista = true; hojaMs = ahora; cuenta.capas++;
    }
    const x = art.getContext('2d');
    x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    pintaFondo(x, d, vivo.el, w, h);
    x.drawImage(hoja, 0, 0);
    x.restore();
    if (d.style.finish) D.acaba(art, d, t, null, photo);   // (el acabado va sobre la pieza entera)
    cuenta.cuadros++;
    return true;
  }
  Gestos.pintor(pintaVista);

  // ── LA ENTRADA POR CONTRATO: {que:'foto', fotoId, medio:'video'} → Fondo.video(fotoId) ─────────────────────────────
  // El proyecto nuevo ya está abierto (en blanco). El formato, el más cercano a la proporción del video; sin paso de
  // deshacer; la anotación aux.video se retira porque ahora el fondo lo referencia.
  async function video(fotoId) {
    let blob = null;
    try { blob = await P.foto(fotoId); } catch (_) {}
    if (!blob) { status('NO SE ENCONTRÓ EL VIDEO · PIEZA EN BLANCO'); return; }
    const el = nuevoVideo(blob); let m = null;
    try { m = await metadatos(el, 10000); } catch (_) {} finally { sueltaVideo(el); }
    if (!m) { status('NO SE PUDO LEER EL VIDEO · PIEZA EN BLANCO'); return; }
    if (state.view !== 'editor' || !state.doc) return;
    const d = state.doc;
    d.format = formatoPara(m.w / m.h); D.arrange(d);
    d.fondo = { tipo: 'imagen', fotoId, medio: 'video', x: .5, y: .5, escala: 1 };
    if (state.aux?.video?.fotoId === fotoId) { const { video: _, ...resto } = state.aux; state.aux = Object.keys(resto).length ? resto : undefined; }
    resizeArt(); info(); editorDirty = true; saved(); drawRail(); sincroniza();
    avisaLargo(m.dur);
  }
  // Un video del aparato para el fondo (FONDO › FOTO › ELEGIR): se comprueba que se lea y que quepa ANTES de guardarlo,
  // así un video que no entra no deja ni el fondo a medias ni un archivo sin dueño.
  let turno = 0;
  // nueva: el video es la pieza entera (llegó de fuera): se abre un proyecto a su proporción, con su nombre.
  async function archivo(file, { nueva = false } = {}) {
    if (!file || !nueva && (state.view !== 'editor' || !state.doc)) return;
    const yo = ++turno;
    status('ABRIENDO VIDEO');
    const el = nuevoVideo(file); let m = null;
    try { m = await metadatos(el); await primerCuadro(el); } catch (_) { m = null; } finally { sueltaVideo(el); }
    if (yo !== turno) return;
    if (!m) { status('ESTE VIDEO NO ABRE AQUÍ · PRUEBA EN MP4 (H.264)'); return; }
    if (!(await cabe(file.size))) { status('SIN ESPACIO PARA EL VIDEO'); return; }
    let id;
    try { id = await P.guardaFoto(file.slice(0, file.size, file.type || 'video/mp4')); }
    catch (err) { console.error(err); status(cupo(err) ? 'SIN ESPACIO PARA EL VIDEO' : 'NO SE GUARDÓ EL VIDEO'); return; }
    if (yo !== turno || !nueva && state.view !== 'editor') return;   // (sin dueño: la limpieza del arranque lo quita)
    if (nueva) {
      const d = docEnBlanco(); d.format = D.formatoPara(m.w / m.h, true); d.fondo = { tipo: 'imagen', fotoId: id, medio: 'video', x: .5, y: .5, escala: 1 };
      if (!enBlanco(d)) return;
      nombraDe(file); sincroniza(); avisaLargo(m.dur); return true;
    }
    checkpoint();
    state.doc.fondo = { ...(state.doc.fondo || {}), tipo: 'imagen', fotoId: id, medio: 'video', x: .5, y: .5, escala: 1 };
    editorDirty = true; saved(); drawRail(); sincroniza(); status('FONDO LISTO');
    avisaLargo(m.dur);
  }
  // (Fondo lo comparten las piezas: la de texturas pone Fondo.textura. Si ya existe —propiedad global o un `const` de un
  //  guion anterior— se le añade lo de aquí; si no, se crea. Ninguna pisa a la otra)
  let yaHay = null;
  try { yaHay = typeof Fondo === 'object' && Fondo ? Fondo : null; } catch (_) {}
  if (yaHay) Object.assign(yaHay, { video, archivo });
  else globalThis.Fondo = Object.assign(globalThis.Fondo || {}, { video, archivo });
  // El selector del aparato: imagen y video solo cuando es para el fondo (la FOTO de una capa sigue siendo imagen).
  const entrada = document.getElementById('file');
  entrada?.addEventListener('click', () => { try { entrada.accept = destinoFoto === 'fondo' || destinoFoto === 'abre' ? 'image/*,video/*' + flipCrudo.ACEPTA : 'image/*' + flipCrudo.ACEPTA; } catch (_) {} });

  // ── LA PESTAÑA VIDEO de FONDO: pausa, sonido mientras se edita y volver al inicio (con su duración) ─────────────────
  Banda.registraIcono('video', '<rect x="3.5" y="6" width="12" height="12" rx="2"/><path d="M15.5 10.5l5-3v9l-5-3z"/>');
  Banda.registraIcono('pausa', '<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="2.6"/>');
  Banda.registraIcono('sigue', '<path d="M8 5v14l11-7z"/>');
  Banda.registraIcono('sonido', '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>');
  Banda.registraIcono('mudo', '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>');
  Banda.registraPestana({
    id: 'video', donde: 'fondo',
    crea: (o, A) => {
      const f = state.doc?.fondo;
      if (!esVideo(f)) return null;
      return { id: 'video', nombre: 'VIDEO', icono: 'video', fila: rail => {
        const v = vivo?.fotoId === f.fotoId ? vivo : null, pausa = !!v?.pausa, sonido = !!v?.sonido, dur = v?.dur || 0, fila = A.div('viva teclas');
        fila.append(
          A.tecla('video-pausa', { icono: pausa ? 'sigue' : 'pausa', texto: pausa ? 'SIGUE' : 'PAUSA', desc: pausa ? 'Seguir el video' : 'Pausar el video', pulsada: pausa,
            fn: () => { if (!v) return; v.pausa = !v.pausa; sincroniza(); drawRail(); } }),
          A.tecla('video-sonido', { icono: sonido ? 'sonido' : 'mudo', texto: 'SONIDO', desc: sonido ? 'Quitar el sonido mientras editas' : 'Oír el sonido mientras editas', pulsada: sonido,
            fn: () => { if (!v) return; v.sonido = !v.sonido; sincroniza(); drawRail(); } }),
          A.tecla('video-inicio', { icono: 'original', texto: dur > TOPE + .5 ? 'SALEN ' + mmss(TOPE) + ' DE ' + mmss(dur) : dur ? mmss(dur) : 'INICIO',
            desc: 'Al inicio' + (dur ? ' · el video dura ' + mmss(dur) + (dur > TOPE + .5 ? '; al sacar salen ' + mmss(TOPE) : '') : ''),
            fn: () => { if (!v?.el) return; v.el.currentTime = 0; editorDirty = true; } }));
        rail.append(fila);
      } };
    },
  });

  // ── LAS TOMAS DEL CARRETE DE FLIP como fuente (fotos en FOTO; fotos y videos en FONDO › FOTO) ───────────────────────
  // La lista y las miniaturas son las que guarda el carrete (flipCarrete.list: sin el archivo); el archivo se pide al
  // tocar una. Solo lectura: nada del carrete se cambia.
  const minis = new Map();
  const decodifica = url => { if (!url) return Promise.resolve(null); const im = new Image(); im.src = url; return im.decode().then(() => im, () => null); };
  function marca(g, w, h) {   // (un video: su triángulo en la esquina)
    const r = Math.min(w, h) * .17, x = w - r * 1.3, y = h - r * 1.3;
    g.fillStyle = 'rgba(23,27,18,.75)'; g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill();
    g.fillStyle = '#f3eedd'; g.beginPath(); g.moveTo(x - r * .32, y - r * .5); g.lineTo(x + r * .55, y); g.lineTo(x - r * .32, y + r * .5); g.closePath(); g.fill();
  }
  function miniatura(c, toma) {
    let e = minis.get(toma.id);
    if (!e) { e = { im: undefined }; e.p = decodifica(toma.thumb).then(im => { e.im = im; }); minis.set(toma.id, e); if (minis.size > 80) minis.delete(minis.keys().next().value); }
    const pon = () => {
      if (!c.width || !c.height) return;
      const g = c.getContext('2d'), w = c.width, h = c.height, im = e.im;
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#2d3324'; g.fillRect(0, 0, w, h);
      if (im) { const k = Math.max(w / im.naturalWidth, h / im.naturalHeight); g.drawImage(im, (w - im.naturalWidth * k) / 2, (h - im.naturalHeight * k) / 2, im.naturalWidth * k, im.naturalHeight * k); }
      if (toma.video) marca(g, w, h);
    };
    pon();
    if (e.im === undefined) return e.p.then(pon);
  }
  Lienzo.bandeja()?.registraFuente({
    id: 'carrete', nombre: 'DEL CARRETE',
    lista: async () => {
      if (typeof flipCarrete === 'undefined') return [];
      const tomas = (await flipCarrete.list()).filter(c => c.video || /^image\//.test(c.type || '')).slice(0, 24);
      let nf = 0, nv = 0;
      return tomas.map(c => ({
        id: String(c.id), nombre: c.video ? 'VIDEO ' + (++nv) : 'FOTO ' + (++nf), medio: c.video ? 'video' : undefined,
        pinta: lienzo => miniatura(lienzo, c),
        blob: async () => {
          const b = (await flipCarrete.get(c.id))?.blob;
          if (!b) throw new Error('la toma ya no está');
          if (c.video && !(await cabe(b.size))) throw new Error('sin espacio');
          return b;
        },
      }));
    },
  });

  // ── SACAR con fondo de video: la pieza entera, en tiempo real, con el sonido del video ─────────────────────────────
  // El formato del archivo, con el criterio de la app (index.html · _getFlipRecorderMimeCandidates): MP4 primero en el
  // teléfono; en la computadora H.264 (+AAC) si lo hay, luego WebM; con sonido se pide AAC por su nombre.
  const movil = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function tipoDeGrabacion(sonido) {
    const mp4 = sonido ? ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4'] : ['video/mp4;codecs=avc1', 'video/mp4'];
    const webm = sonido ? ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'] : ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'];
    const lista = movil ? [...mp4, ...webm] : [mp4[0], ...webm, ...mp4.slice(1)];
    return lista.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch (_) { return false; } }) || '';
  }
  // El MP4 del grabador es fragmentado: sale «sellado» de una pieza, como los de la app (../mp4-flat.js).
  let plano = null;
  function cargaPlano() {
    if (globalThis.flipMp4) return Promise.resolve(globalThis.flipMp4);
    return plano || (plano = new Promise(ok => {
      const s = document.createElement('script'); s.src = '../mp4-flat.js';
      s.onload = () => ok(globalThis.flipMp4 || null); s.onerror = () => { plano = null; ok(null); };
      document.head.append(s);
    }));
  }
  async function sella(blob) {
    try { const M = await cargaPlano(); if (M) { const r = await M.flatten(blob); if (r?.blob) blob = r.blob; } } catch (err) { console.error(err); }
    return blob.type === 'video/mp4' ? blob : blob.slice(0, blob.size, 'video/mp4');
  }
  // El sonido del video para el grabador: lo que el video entrega por su flujo (Chrome, Firefox); si no hay flujo
  // (Safari), por el motor de sonido abierto en el toque de SACAR. Un video sin sonido da cero pistas.
  let motorSonido = null;
  const sinFlujo = () => typeof HTMLMediaElement !== 'undefined' && !HTMLMediaElement.prototype.captureStream && !HTMLMediaElement.prototype.mozCaptureStream;
  function alistaSonido() {
    if (!sinFlujo()) return;
    try { const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (AC) { motorSonido ||= new AC(); motorSonido.resume?.().catch(() => {}); } } catch (_) {}
  }
  function pistasDeSonido(el, g) {
    const captura = el.captureStream || el.mozCaptureStream;
    if (captura) {
      try {
        const s = captura.call(el);
        for (const t of s.getVideoTracks()) t.stop();   // (del video solo hace falta su sonido: la imagen sale del lienzo)
        g.pistas.push(...s.getAudioTracks()); return s.getAudioTracks();
      } catch (err) { console.error(err); }
    }
    if (motorSonido) {
      try {
        if (el.audioTracks && el.audioTracks.length === 0) return [];
        const fuente = motorSonido.createMediaElementSource(el), destino = motorSonido.createMediaStreamDestination();
        fuente.connect(destino); g.desconecta = () => { try { fuente.disconnect(); } catch (_) {} };
        return destino.stream.getAudioTracks();
      } catch (err) { console.error(err); }
    }
    return [];
  }
  let grabacion = null;
  function cancela() { const g = grabacion; if (!g || g.cancelado) return; g.cancelado = true; g.fin?.(); }
  function poneCancelar() {
    const a = document.getElementById('aviso');
    if (!a || !grabacion || document.getElementById('avisoCancelar')) return;
    const b = document.createElement('button'); b.type = 'button'; b.id = 'avisoCancelar'; b.textContent = 'CANCELAR';
    b.setAttribute('aria-label', 'Cancelar: no sale nada'); b.title = 'Cancelar'; b.onclick = cancela;
    a.append(b);
  }
  async function graba(d, foto, base, progreso) {
    if (grabacion) throw abortado();   // (una sola grabación a la vez: SACAR ya lo cuida con `exporting`)
    let blob = null;
    try { blob = await P.foto(d.fondo.fotoId); } catch (_) {}
    if (!blob) return [];
    const g = grabacion = { cancelado: false, el: null, rec: null, pausada: false, lienzos: [], pistas: [], fin: null, raf: 0, desconecta: null };
    const id = d.fondo.fotoId, antes = D.fotos.get(id);
    try {
      // (callado: el flujo del video lleva su sonido aunque no suene —medido en Chrome—; sin flujo, el sonido va por el
      //  motor de sonido y el video tiene que sonar hacia él, no hacia las bocinas)
      const el = g.el = nuevoVideo(blob, sinFlujo() && !!motorSonido); el.loop = false;
      try { await metadatos(el); } catch (err) { console.error(err); return []; }   // (un video ilegible: sale el PNG solo)
      const largo = (await duracion(el)) || TOPE, corte = corteDe(d.fondo, largo), total = Math.min(TOPE, (corte.b - corte.a) / corte.vel), hasta = Math.min(corte.b, corte.a + TOPE * corte.vel);
      el.playbackRate = corte.vel;
      if (g.cancelado) throw abortado();
      const ancho = D.anchoSale(d.format), alto = par(ancho / D.formats[d.format][2]);
      const lienzo = (k, w, h, capa) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.__capa = capa; g.lienzos.push(c); return c; };
      const c = lienzo('sale', ancho, alto, 'video:sale'), capas = lienzo('capas', ancho, alto, 'video:sale-capas'), x = c.getContext('2d');
      const mueve = D.seMueve(d), revela = !!d.style.revelado;
      if (revela) D.fotos.set(id, el);   // (REVELAR: la pieza entera cada cuadro, con este video de fondo)
      let capasMs = -1e9;
      // (mientras se graba, el editor no pinta: la pieza a la vista es lo que se va grabando, en chico)
      const vista = document.getElementById('art');
      const pinta = () => {
        const s = Math.max(0, el.currentTime - corte.a) / corte.vel, t = (s % D.LAZO) / D.LAZO, ahora = performance.now();
        if (revela) D.draw(c, d, foto, t);
        else {
          if (capasMs < 0 || (mueve && ahora - capasMs >= 66)) { D.draw(capas, d, foto, t, null, null, { base: false, acabado: false }); capasMs = ahora; }
          x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
          pintaFondo(x, d, el, ancho, alto); x.drawImage(capas, 0, 0); x.restore();
          if (d.style.finish) D.acaba(c, d, t, null, foto);
        }
        if (vista && !vista.hidden && vista.width > 1) {
          const v = vista.getContext('2d');
          v.save(); v.setTransform(1, 0, 0, 1, 0, 0); v.globalAlpha = 1; v.globalCompositeOperation = 'copy'; v.drawImage(c, 0, 0, vista.width, vista.height); v.restore();
        }
      };
      const flujo = c.captureStream(CPS); g.pistas.push(...flujo.getTracks());
      const sonido = d.fondo.mudo ? [] : pistasDeSonido(el, g), tipo = tipoDeGrabacion(sonido.length > 0);
      const opciones = { videoBitsPerSecond: movil ? 6e6 : 16e6 }; if (tipo) opciones.mimeType = tipo; if (sonido.length) opciones.audioBitsPerSecond = 128000;
      const rec = g.rec = new MediaRecorder(new MediaStream([...flujo.getVideoTracks(), ...sonido]), opciones);
      const trozos = [];   // (de esta grabación y de ninguna otra)
      const parado = new Promise((ok, no) => { rec.ondataavailable = e => { if (e.data?.size) trozos.push(e.data); }; rec.onstop = ok; rec.onerror = e => no(e.error || new Error('la grabación falló')); });
      parado.catch(() => {});
      el.currentTime = corte.a;
      if (el.seeking) await espera(el, 'seeked', 4000).catch(() => {});
      await primerCuadro(el).catch(() => {}); el.pause(); if (Math.abs(el.currentTime - corte.a) > .001) { el.currentTime = corte.a; await espera(el, 'seeked', 4000).catch(() => {}); }
      if (g.cancelado) throw abortado();
      pinta();
      const avance = s => { progreso('SACANDO VIDEO · ' + Math.min(Math.round(total), s) + ' / ' + Math.round(total) + ' s'); poneCancelar(); };
      avance(0);
      rec.start(1000);
      // (un navegador que no deja sonar el video fuera del toque: sale callado antes que no salir)
      await el.play().catch(() => { el.muted = true; return el.play(); });
      await new Promise(ok => {
        let ultimo = -1, seg = 0;
        g.fin = ok;
        const vuelta = () => {
          if (g.cancelado || el.ended || el.currentTime >= hasta - .001) { ok(); return; }
          if (el.currentTime !== ultimo) { ultimo = el.currentTime; pinta(); }
          const s = Math.floor(Math.max(0, el.currentTime - corte.a) / corte.vel);
          if (s !== seg) { seg = s; avance(s); }
          g.raf = requestAnimationFrame(vuelta);
        };
        vuelta();
      });
      el.pause();
      if (!g.cancelado) { pinta(); avance(Math.round(total)); }
      if (rec.state !== 'inactive') rec.stop();
      await Promise.race([parado, new Promise(ok => setTimeout(ok, 4000))]);
      if (g.cancelado) throw abortado();
      const limpio = String(rec.mimeType || tipo || 'video/webm').split(';')[0], mp4 = /mp4/i.test(limpio);
      if (!trozos.length) throw new Error('la grabación salió vacía');
      let out = new Blob(trozos, { type: limpio });
      if (mp4) out = await sella(out);
      return [{ name: base + '.' + (mp4 ? 'mp4' : 'webm'), blob: out }];
    } finally {
      cancelAnimationFrame(g.raf);
      try { if (g.rec && g.rec.state !== 'inactive') g.rec.stop(); } catch (_) {}
      if (g.rec) g.rec.ondataavailable = g.rec.onstop = g.rec.onerror = null;
      for (const t of g.pistas) { try { t.stop(); } catch (_) {} }
      g.desconecta?.();
      if (antes) D.fotos.set(id, antes); else if (D.fotos.get(id) === g.el) D.fotos.delete(id);
      sueltaVideo(g.el);
      for (const c of g.lienzos) { c.width = 0; c.height = 0; }   // (los lienzos de la salida se sueltan)
      grabacion = null;
      document.getElementById('avisoCancelar')?.remove();
      setTimeout(sincroniza, 0);
    }
  }
  Carrete.registraSalida({
    id: 'video-fondo', sinMovimiento: true,
    // (se pregunta una vez, al empezar a sacar y aún dentro del toque: el video de la vista se queda en el cuadro que se
    //  ve —ese es el PNG— y, si hace falta, se abre el motor de sonido)
    cuando: d => { const si = esVideo(d?.fondo); if (si) { if (vivo?.el && !vivo.el.paused) vivo.el.pause(); alistaSonido(); } return si; },
    saca: ({ doc, foto, base, progreso }) => graba(doc, foto, base, progreso),
  });
  // Oculta la página: la vista se para y la grabación espera (grabador y video en pausa) hasta volver.
  document.addEventListener('visibilitychange', () => {
    const g = grabacion;
    if (g?.rec && g.el) {
      if (document.hidden) { if (g.rec.state === 'recording') g.rec.pause(); g.el.pause(); g.pausada = true; }
      else if (g.pausada) { g.pausada = false; if (g.rec.state === 'paused') g.rec.resume(); g.el.play().catch(() => {}); }
    }
    sincroniza();
  });
  setInterval(sincroniza, 250);

  // LA PISTA (video-pista.js): lo que necesita la tira de cuadros para enseñar y mover el corte.
  const pista = {
    esVideo, corteDe, mmss, vivo: () => vivo, nuevoVideo, sueltaVideo, espera, metadatos,
    pausa: si => { if (vivo) { vivo.pausa = si ?? !vivo.pausa; sincroniza(); } },
    sonido: () => { if (vivo) { vivo.sonido = !vivo.sonido; sincroniza(); } },
    va: s => { if (vivo?.el) { vivo.el.currentTime = Math.max(0, Math.min(s, Math.max(0, vivo.dur - .02))); editorDirty = true; } },
    arrastra: si => { if (vivo) { vivo.arrastra = si; sincroniza(); } },
  };
  globalThis.VideoFondo = {
    TOPE, cancela, pista,
    estado: () => ({ fotoId: vivo?.fotoId || null, cuadro: !!vivo?.cuadro, corre: !!vivo?.el && !vivo.el.paused, pausa: !!vivo?.pausa,
      sonido: !!vivo?.el && !vivo.el.muted, dur: vivo?.dur || 0, grabando: !!grabacion, capas: cuenta.capas, cuadros: cuenta.cuadros }),
  };
})();
