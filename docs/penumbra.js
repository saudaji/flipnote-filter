// FLIP · PENUMBRA: video fluido con poca luz.
//   Con poca luz el teléfono alarga la exposición y entrega menos cuadros (un Pixel 10, 15 por segundo): la toma sale a
//   24 o 30, pero con la mitad de los cuadros repetidos. Pedir un mínimo de cuadros por segundo no sirve: Chrome lo
//   acepta y la cámara no lo cumple. Lo que sí: exposición en manual a 1/24 s y más ISO, con la misma luz.
//   (1/24 y no 1/30: medido, con poca luz el sensor del Pixel no pasa de 24; a 1/30 los reparte a tirones —33 y 67 ms— y
//   a 1/24 llegan parejos, uno cada 42 ms, y con menos ruido.)
//   · Solo en CÁMARA · VIDEO, y solo si la cámara llega de verdad lenta (se mide; con luz normal no toca nada).
//   · La luz que se busca es la que daba el automático: se mide antes y el ISO se afina midiendo la imagen, porque lo que
//     publica la pista en automático no es de fiar. Tope: ISO_MAX (más allá, el ruido pesa más que la fluidez).
//   · Entra en el visor y también a media toma, si se empezó con luz y se pasó a lo oscuro. Ahí el salto de exposición se
//     vería en el archivo: se parte del ISO del codo (el equivalente al automático cuando apenas se frena, que se aprende
//     por cámara) y se corrige de a medio paso de luz (de un golpe solo si se quedó lejísimos: mejor un
//     instante que varios segundos). Ya asentado, sigue la luz a pasos chicos, y
//     suelta si la escena se aclara.
//   · Si no alcanza con el ISO, o la cámara no se acelera, vuelve al automático.
//   · Al salir de VIDEO, encender la luz, ocultar la app o cambiar de cámara: exposición continua.
(function () {
  'use strict';
  const TIEMPO = 10000 / 24;          // 1/24 s, en unidades de exposureTime (100 µs)
  const LENTA = 20.4;                 // cuadros por segundo: por debajo, la cámara va lenta
  const VENTANA = 0.5;                // s que se miran para medir la cadencia
  const ISO_MAX = 3200, ISO_INICIO = 800;
  const LATENCIA = 12;                // cuadros que tarda el sensor en aplicar una orden
  const AFINA_EV = 0.08, SIGUE_EV = 0.2, FALTA_EV = 0.5;
  const PASO_TOMA_EV = 1 / 6;         // lo más que se mueve de una vez con una toma en marcha
  const PASO_ENTRA_EV = 1 / 2;        // lo mismo, en las primeras correcciones después de entrar a media toma
  const ISO_CODO = 600;               // sin nada aprendido (Pixel 10, medido: de 530 a 690)
  const PAUSA = 20000;                // ms sin reintentar cuando el ISO no alcanzó
  const S = { activa: true, track: null, caps: null, fase: 'fuera', via: '', turno: 0, lazo: 0, cuadro: 0, espera: 0, ini: null, fps: 0, lentas: 0,
    luces: [], objetivo: 0, iso: 0, isoBase: 0, isoUltimo: ISO_INICIO, lecturas: [], afina: 0, fpsAntes: 0, vistas: 0, pausa: 0, no: new WeakSet(), log: [],
    rapida: false, codo: false, entra: 0, codos: new Map() };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const snap = (v, r) => clamp(r.step > 0 ? r.min + Math.round((v - r.min) / r.step) * r.step : v, r.min, r.max);
  const pista = () => (typeof stream !== 'undefined' && stream && stream.getVideoTracks()[0]) || null;
  const grabando = () => typeof flipToma !== 'undefined' && flipToma.activa > 0;
  const anota = (que, mas) => { S.log.push({ t: Math.round(performance.now()), que, ...mas }); if (S.log.length > 60) S.log.shift(); };

  function capsDe(track) {
    try {
      const c = track.getCapabilities(), m = c.exposureMode || [];
      if (!m.includes('manual') || !m.includes('continuous') || !(c.exposureTime.min <= TIEMPO && c.exposureTime.max >= TIEMPO) || !(c.iso.max > c.iso.min)) return null;
      return { tiempo: c.exposureTime, iso: { min: c.iso.min, max: Math.min(c.iso.max, ISO_MAX), step: c.iso.step } };
    } catch (_) { return null; }
  }
  function quiere() {
    const t = pista();
    return S.activa && !!t && t.readyState === 'live' && !document.hidden && !S.no.has(t) && typeof vid.requestVideoFrameCallback === 'function'
      && camMode === 'video' && activeTab === 'cam' && !window.flipPortal?.active && !window.flipLuz?.on()
      && !(camFamily === 'FILM' && window.flipCaptura?.state().proteger);
  }
  // Una orden de exposición en la cola de la pista, sin perder lo demás que tenía pedido (medida, zoom, cadencia).
  function manda(track, ajuste) {
    const limpia = o => { const c = { ...o }; for (const k of ['exposureMode', 'exposureTime', 'iso']) delete c[k]; return c; };
    const aplica = async () => {
      if (track.readyState !== 'live') return false;
      const base = limpia(track.getConstraints?.()), otras = (base.advanced || []).map(limpia).filter(a => Object.keys(a).length);
      await track.applyConstraints({ ...base, advanced: [...otras, ajuste] });
      return true;
    };
    return Promise.resolve(window.flipCaptura?.ordenar ? flipCaptura.ordenar(track, aplica) : aplica()).catch(() => false);
  }

  // Luz lineal media del cuadro. En Android, de los datos que sensor.js ya copió; donde no hay copia, de una miniatura del
  // video. Las dos no miden igual: se compara siempre con la misma con que se tomó el objetivo (null: ahora no se puede).
  const lut = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
  let ctx = null;
  function luz(fija) {
    const copia = typeof flipSensor !== 'undefined' ? flipSensor.luz(vid, lut) : null;
    if (copia !== null) return fija === 'video' ? null : ((S.via = 'copia'), copia);
    if (fija === 'copia') return null;
    S.via = 'video';
    ctx = ctx || Object.assign(document.createElement('canvas'), { width: 48, height: 48 }).getContext('2d', { willReadFrequently: true });
    ctx.drawImage(vid, 0, 0, 48, 48);
    const d = ctx.getImageData(0, 0, 48, 48).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += 0.2126 * lut[d[i]] + 0.7152 * lut[d[i + 1]] + 0.0722 * lut[d[i + 2]];
    return s / 2304;
  }

  function pon(iso, motivo) {
    const track = S.track, turno = S.turno;
    S.iso = S.isoUltimo = iso; S.lecturas = []; S.espera = S.cuadro + LATENCIA;
    anota(motivo, { iso: Math.round(iso) });
    manda(track, { exposureMode: 'manual', exposureTime: snap(TIEMPO, S.caps.tiempo), iso }).then(ok => {
      if (ok || turno !== S.turno) return;
      S.no.add(track); suelta('la cámara no quiso');
    });
  }
  function reinicia(fase) { S.fase = fase; S.ini = null; S.fps = 0; S.lentas = 0; S.luces = []; S.lecturas = []; S.afina = 0; S.vistas = 0; S.isoBase = 0; S.entra = 0; S.codo = false; }
  function suelta(motivo) {
    const track = S.track, estaba = S.fase === 'puesta';
    S.turno++; reinicia('mira'); S.espera = S.cuadro + 3 * LATENCIA;       // (que el automático se asiente antes de volver a medir)
    if (!estaba || !track || track.readyState !== 'live') return;
    anota('suelta', { motivo });
    // (nunca se queda la cámara en manual: si la orden falla se repite una vez)
    manda(track, { exposureMode: 'continuous' }).then(ok => { if (!ok && track.readyState === 'live') setTimeout(() => { if (S.fase !== 'puesta') manda(track, { exposureMode: 'continuous' }); }, 400); });
  }

  function cadencia(meta) {
    if (!S.ini) { S.ini = [meta.mediaTime, meta.presentedFrames]; return false; }
    const dt = meta.mediaTime - S.ini[0];
    if (dt < 0) { S.ini = null; return false; }
    if (dt < VENTANA) return false;
    S.fps = (meta.presentedFrames - S.ini[1]) / dt; S.ini = [meta.mediaTime, meta.presentedFrames];
    return true;
  }
  function mira(meta) {
    if (S.cuadro < S.espera || performance.now() < S.pausa) { S.ini = null; return; }
    if (cadencia(meta)) { S.lentas = S.fps < LENTA ? S.lentas + 1 : 0; if (!S.lentas) S.rapida = true; }
    if (!S.lentas || typeof _flipRecStarting !== 'undefined' && _flipRecStarting) { S.luces = []; return; }
    if (S.cuadro % 2) return;
    const via = S.via, l = luz();
    if (via !== S.via) S.luces = [];
    S.luces.push(l);
    if (S.luces.length > 3) S.luces.shift();
    if (S.lentas < 2 || S.luces.length < 3) return;
    const o = S.luces.slice().sort((a, b) => a - b);
    const toma = grabando();
    if (o[2] - o[0] > (toma ? 0.25 : 0.05) * o[2]) return;                  // (el automático todavía se mueve; en una toma, la cámara también)
    S.objetivo = Math.max(o[1], 1e-5); S.fpsAntes = S.fps; S.fase = 'puesta'; S.afina = 5; S.ini = null; S.vistas = 0;
    // (de rápida a lenta: el automático apenas pasó el codo. Si ya venía lenta, lo último que sirvió)
    S.codo = S.rapida; S.rapida = false; S.entra = toma ? 6 : 0;
    pon(snap(toma && S.codo ? S.codos.get(S.track.label) || ISO_CODO : S.isoUltimo, S.caps.iso), toma ? 'toma en marcha' : 'toma');
  }
  function sigue(meta) {
    if (S.cuadro < S.espera) { S.ini = null; return; }
    if (cadencia(meta) && !S.vistas++ && S.fps < S.fpsAntes * 1.2) { S.no.add(S.track); suelta('no se aceleró'); return; }
    if (S.cuadro % 3) return;
    const l = luz(S.via);
    if (l === null) return;
    S.lecturas.push(Math.log2(S.objetivo / Math.max(l, 1e-6)));
    if (S.lecturas.length < 2) return;
    const [a, b] = S.lecturas, r = (a + b) / 2, umbral = S.afina ? AFINA_EV : SIGUE_EV;
    S.lecturas = [b];
    if (Math.sign(a) !== Math.sign(b) || Math.min(Math.abs(a), Math.abs(b)) < umbral) { asienta(); return; }
    const toma = grabando(), tope = !toma || S.entra && Math.abs(r) > 1 ? 3 : S.entra ? PASO_ENTRA_EV : PASO_TOMA_EV, paso = clamp(r, -tope, tope);
    const iso = snap(S.iso * 2 ** paso, S.caps.iso);
    if (S.isoBase && iso < S.isoBase / 2) { suelta('la escena se aclaró'); return; }
    if (iso === S.iso) {
      if (iso <= S.caps.iso.min) { suelta('hay luz de sobra'); return; }
      if (r > FALTA_EV && !toma) { S.pausa = performance.now() + PAUSA; suelta('no alcanza el ISO'); return; }
      asienta(); return;
    }
    if (S.afina) S.afina--;
    if (S.entra) S.entra--;
    pon(iso, 'afina');
  }
  function asienta() {
    S.afina = 0; S.entra = 0;
    if (!S.isoBase) {
      if (S.codo) S.codos.set(S.track.label, S.iso);
      S.isoBase = S.iso; anota('lista', { iso: Math.round(S.iso), fps: +S.fps.toFixed(1) });
    }
  }

  function tic(ahora, meta) {
    S.lazo = 0;
    if (!quiere() || pista() !== S.track) { sync(); return; }
    S.lazo = vid.requestVideoFrameCallback(tic);
    S.cuadro++;
    if (S.fase === 'puesta') sigue(meta); else mira(meta);
  }
  // Lo llama index.html en cada cambio de modo, cámara o módulo (_camAjusta). Barato: si nada cambió, no hace nada.
  function sync() {
    const t = pista(), va = quiere();
    if (S.track && (!va || t !== S.track)) {
      suelta('fuera');
      if (S.lazo) { try { vid.cancelVideoFrameCallback(S.lazo); } catch (_) {} S.lazo = 0; }
      S.track = null; S.fase = 'fuera';
    }
    if (!va || S.track) return;
    const caps = capsDe(t);
    if (!caps) return;
    S.track = t; S.caps = caps; S.cuadro = 0; S.espera = 0; S.pausa = 0; S.rapida = false; reinicia('mira');
    S.lazo = vid.requestVideoFrameCallback(tic);
  }
  // Una toma que arranca justo mientras se ajusta espera a que termine; con luz normal no espera nada.
  async function lista(ms = 1800) {
    const fin = performance.now() + ms;
    while (performance.now() < fin && (S.fase === 'puesta' ? !S.isoBase : S.fase === 'mira' && S.lentas > 0 && performance.now() >= S.pausa)) await new Promise(r => setTimeout(r, 30));
  }
  document.addEventListener('visibilitychange', sync);
  vid.addEventListener('playing', sync);
  window.flipPenumbra = { sync, lista, config(o) { if ('activa' in o) { S.activa = !!o.activa; sync(); } },
    state: () => ({ activa: S.activa, fase: S.fase, puesta: S.fase === 'puesta', lista: S.isoBase > 0, iso: Math.round(S.iso), fps: +S.fps.toFixed(1), objetivo: +S.objetivo.toFixed(5), log: S.log.slice() }) };
  sync();
})();
