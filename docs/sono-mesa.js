// SONO · MESA y mandos de pantalla bloqueada. Lo carga el base (sono-aparatos.js) al entrar a SONO.
//
// MESA es una presentación de escucha, no un estado musical: quita la barra, deja el material del aparato
// a toda la pantalla y pone la hora en su reloj. Su estado es body[data-sono-mesa] ("" con luz, "atenuada"
// tras el reposo); no usa los selectores ni el temporizador del reposo de cámara (rest.js) y no pide
// pantalla completa. Mientras esté elegida y visible pide la pantalla despierta; la suelta al salir, al
// ocultarse o al taparla el lanzador; si el sistema la retira, lo dice en el canto y deja reintentar con un
// toque; si la niega, se acepta el apagado. A los cfg.reposo ms sin tocar atenúa todo menos el reloj; un
// toque devuelve la luz sin pulsar nada. Al cambiar el minuto el conjunto se corre uno o dos píxeles.
//
// Mandos de bloqueo (Media Session), sólo para el archivo local que suena en el transporte común: acción
// por acción, la que el navegador admite; las mismas órdenes que las teclas del aparato; estado y posición
// sólo confirmados; se retiran al expulsar, al salir o al destruir.
(() => {
  'use strict';
  const cfg = {
    reposo: 15 * 60000,          // ms sin tocar antes de atenuar
    ahora: () => Date.now(),     // reloj de pared (las pruebas lo adelantan)
    paso: 10,                    // s de retroceso y avance si el sistema no pide otro desplazamiento
    vuelta: 4000,                // ms que el reloj enseña el tiempo de la pista al pulsarlo en MESA
  };
  // Una órbita de ocho puntos: cada minuto el conjunto se mueve 1 px en cada eje, nunca más de 2 del centro.
  const ORBITA = [[1,0],[2,1],[1,2],[0,1],[-1,0],[-2,-1],[-1,-2],[0,-1]];
  const ACCIONES = ['play','pause','previoustrack','nexttrack','seekbackward','seekforward','seekto'];
  const vivos = { instancias: 0, temporizadores: 0, bloqueos: 0, acciones: 0 };
  const dos = n => String(n).padStart(2, '0');
  function crear(base) {
    vivos.instancias++;
    const vida = new AbortController();
    const on = (n, ev, fn, o = {}) => n.addEventListener(ev, fn, { ...o, signal: vida.signal });
    const timers = new Map();
    function temporizador(nombre, fn, ms) {
      parar(nombre);
      const id = setTimeout(() => { timers.delete(nombre); vivos.temporizadores--; fn(); }, Math.max(0, ms));
      timers.set(nombre, id); vivos.temporizadores++;
    }
    function parar(nombre) {
      if (!timers.has(nombre)) return;
      clearTimeout(timers.get(nombre)); timers.delete(nombre); vivos.temporizadores--;
    }
    let elegida = false, atenuada = false, visible = false, ultima = performance.now(), vueltaHasta = 0, tragarHasta = 0;
    let canto = null, chip = null, reintento = null, velo = null, hueco = null, orbita = -1, cerrando = false;
    // ── Pantalla despierta ──
    let lock = null, pidiendo = false, generacion = 0, pantalla = navigator.wakeLock ? 'libre' : 'sin';
    const quiere = () => elegida && visible && !document.hidden;
    async function pedirPantalla() {
      if (!quiere() || lock || pidiendo) return;
      if (!navigator.wakeLock?.request) { pantalla = 'sin'; return; }
      pidiendo = true;
      const turno = ++generacion;
      pantalla = 'pedida';
      try {
        const s = await navigator.wakeLock.request('screen');
        if (turno !== generacion || !quiere() || vida.signal.aborted) { s.release().catch(() => {}); return; }
        lock = s; vivos.bloqueos++; pantalla = 'activa';
        s.addEventListener('release', () => {
          if (lock !== s) return;                 // la soltamos nosotros
          lock = null; vivos.bloqueos--;
          // Oculta o tapada: no es una retirada; al volver se pide de nuevo. Visible: la retiró el sistema.
          pantalla = quiere() ? 'retirada' : 'libre';
          canto_();
        }, { once: true });
      } catch (_) {
        if (turno === generacion) pantalla = 'negada';   // sin permiso o con ahorro forzado: se acepta el apagado
      } finally {
        if (turno === generacion) pidiendo = false;
        canto_();
      }
    }
    function soltarPantalla() {
      generacion++; pidiendo = false;
      const s = lock; lock = null;
      if (s) { vivos.bloqueos--; s.release().catch(() => {}); }
      if (pantalla !== 'sin') pantalla = 'libre';
    }
    // ── Reloj ──
    // La hora que pinta el aparato; el corrimiento sigue a la misma lectura (cifras y corrimiento, en el mismo cuadro).
    function hora() {
      if (elegida) correr();
      const d = new Date(cfg.ahora());
      return dos(d.getHours()) + ':' + dos(d.getMinutes());
    }
    function correr() {
      const m = Math.floor(cfg.ahora() / 60000);
      const i = ((m % ORBITA.length) + ORBITA.length) % ORBITA.length;
      if (i === orbita) return;
      orbita = i;
      base.root.style.setProperty('--sono-mesa-x', ORBITA[i][0] + 'px');
      base.root.style.setProperty('--sono-mesa-y', ORBITA[i][1] + 'px');
    }
    function alMinuto() {
      if (!elegida || !visible) return;
      correr(); base.pedir();
      const t = cfg.ahora();
      temporizador('minuto', alMinuto, 60000 - (t % 60000) + 30);
    }
    // ── Reposo propio: atenuar sin soltar la solicitud de pantalla ni el reloj ──
    function vigilar() {
      if (!elegida || !visible || atenuada) return parar('reposo');
      const falta = ultima + cfg.reposo - performance.now();
      if (falta <= 0) atenuar(true);
      else temporizador('reposo', vigilar, falta + 20);
    }
    // retener: el toque que devuelve la luz sigue en el velo hasta soltarse (para que no caiga en una tecla).
    function atenuar(si, retener = false) {
      if (atenuada === si) return;
      atenuada = si;
      if (si) {
        parar('reposo');
        // Primero el velo visible (transparente) y luego el atributo: así la luz baja con transición.
        velo.hidden = false; colocado();
        document.body.setAttribute('data-sono-mesa', 'atenuada');
      } else {
        document.body.setAttribute('data-sono-mesa', '');
        if (!retener && velo) velo.hidden = true;
        ultima = performance.now(); vigilar();
      }
      base.pedir();
    }
    function interaccion() { ultima = performance.now(); }
    // El hueco del velo: el reloj del aparato (su tecla «counter»), con aire alrededor.
    function colocado() {
      if (!velo || velo.hidden) return;
      const r = base.relojCaja(), q = base.root.getBoundingClientRect();
      if (!r) { hueco.hidden = true; velo.dataset.sinReloj = ''; return; }
      hueco.hidden = false; delete velo.dataset.sinReloj;
      Object.assign(hueco.style, { left: (r.left - q.left - 8) + 'px', top: (r.top - q.top - 8) + 'px',
        width: (r.width + 16) + 'px', height: (r.height + 16) + 'px' });
    }
    // Los márgenes de los mandos en MESA, en px: zonas seguras del sistema + 2 px por lado (el conjunto mide 2 px
    // de más) + el canto arriba. Devuelve si cambiaron (al girar el teléfono).
    let sonda = null, margen = '';
    function margenes() {
      if (!sonda) {
        sonda = document.createElement('i');
        sonda.style.cssText = 'display:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
        base.root.append(sonda);
      }
      const c = getComputedStyle(sonda), px = v => (parseFloat(v) || 0);
      const m = { izq: px(c.paddingLeft) + 2, der: px(c.paddingRight) + 2, arriba: px(c.paddingTop) + 46, abajo: px(c.paddingBottom) + 2 };
      const firma = JSON.stringify(m);
      if (firma === margen) return false;
      margen = firma;
      for (const [k, v] of Object.entries(m)) base.root.style.setProperty('--sono-mesa-' + k, v + 'px');
      return true;
    }
    on(window, 'resize', () => { if (elegida && margenes()) base.redimensionar(); });
    // ── El canto: la franja superior que devuelve la barra; también avisa si el sistema retiró la pantalla ──
    function canto_() {
      if (!canto) return;
      const retirada = pantalla === 'retirada';
      reintento.hidden = !retirada; chip.hidden = retirada;
      canto.dataset.pantalla = pantalla;
    }
    function montar() {
      canto = document.createElement('button');
      canto.type = 'button'; canto.id = 'sonoMesaCanto';
      canto.setAttribute('aria-label', 'SALIR DE MESA');
      chip = document.createElement('span'); chip.textContent = 'MESA';
      canto.append(chip);
      canto.onclick = () => salir();
      reintento = document.createElement('button');
      reintento.type = 'button'; reintento.id = 'sonoMesaPantalla'; reintento.hidden = true;
      reintento.textContent = 'LA PANTALLA SE PUEDE APAGAR · TOCA PARA MANTENERLA';
      reintento.onclick = () => { interaccion(); pantalla = 'libre'; canto_(); pedirPantalla(); };
      velo = document.createElement('div');
      velo.id = 'sonoMesaVelo'; velo.hidden = true;
      velo.setAttribute('role', 'button');
      velo.setAttribute('aria-label', 'MESA ATENUADA. TOCA PARA RECUPERAR LA LUZ');
      hueco = document.createElement('i');
      velo.append(hueco);
      // El toque que devuelve la luz no pulsa lo que haya debajo: el velo lo recoge y el clic se traga.
      const recoger = e => { e.preventDefault(); e.stopPropagation(); };
      on(velo, 'pointerdown', e => { recoger(e); tragarHasta = performance.now() + 700; interaccion(); atenuar(false, true); });
      for (const ev of ['pointerup', 'pointercancel', 'click']) on(velo, ev, e => { recoger(e); if (!atenuada) velo.hidden = true; });
      base.root.append(canto, reintento, velo);
      canto_();
    }
    function desmontar() {
      for (const n of [canto, reintento, velo, sonda]) n?.remove();
      canto = chip = reintento = velo = hueco = sonda = null; margen = '';
      for (const k of ['izq', 'der', 'arriba', 'abajo', 'x', 'y']) base.root.style.removeProperty('--sono-mesa-' + k);
    }
    // ── Entrar y salir ──
    function entrar() {
      if (elegida) return;
      base.antesDeEntrar();   // cierra el estante y la ampliación (aún sin elegir: no reacciona a ese cambio)
      elegida = true; atenuada = false; orbita = -1; ultima = performance.now();
      visible = !base.apagado();
      montar(); margenes();
      document.body.setAttribute('data-sono-mesa', '');
      correr();
      pedirPantalla(); alMinuto(); vigilar();
      base.mandos(); base.pedir();
      base.enfocar(base.focoMesa() || canto);
    }
    function salir() {
      if (!elegida) return;
      elegida = false; atenuada = false; vueltaHasta = 0;
      parar('reposo'); parar('minuto'); parar('vuelta');
      soltarPantalla();
      desmontar();
      document.body.removeAttribute('data-sono-mesa');
      orbita = -1;
      if (cerrando) return;   // al salir de SONO el base ya se desarma: nada que repintar ni enfocar
      base.mandos(); base.pedir();
      base.enfocar(base.mesaTecla);
    }
    // El base avisa cuando cambia lo que se ve (pestaña, lanzador, estante).
    function verse(si) {
      if (si === visible) return;
      visible = si;
      if (!elegida) return;
      if (!si) { soltarPantalla(); parar('minuto'); parar('reposo'); canto_(); return; }
      // De vuelta (otra app, el lanzador): la luz vuelve y se pide la pantalla de nuevo, sólo si sigue elegida.
      if (atenuada) atenuar(false);
      interaccion(); orbita = -1; correr();
      pedirPantalla(); alMinuto(); vigilar(); canto_();
    }
    // Pulsar el reloj en MESA: una vuelta al tiempo de la pista y regresa a la hora.
    function vuelta() {
      vueltaHasta = performance.now() + cfg.vuelta;
      temporizador('vuelta', () => { vueltaHasta = 0; base.pedir(); }, cfg.vuelta + 10);
    }
    // En la ventana y en captura: antes que el Escape del base (que saldría de MESA) y que las teclas.
    on(window, 'pointerdown', interaccion, { capture: true });
    on(window, 'wheel', interaccion, { capture: true, passive: true });
    on(window, 'keydown', e => {
      interaccion();
      if (!elegida || !atenuada) return;
      e.preventDefault(); e.stopImmediatePropagation();
      atenuar(false);
    }, { capture: true });
    on(window, 'click', e => {
      if (performance.now() < tragarHasta) { e.preventDefault(); e.stopImmediatePropagation(); tragarHasta = 0; }
    }, { capture: true });

    // ── Mandos de bloqueo ──
    const puestas = new Set(), rechazadas = new Set();
    let firmaMeta = '', firmaPos = '', estadoSesion = 'none';
    const sesion = () => navigator.mediaSession || null;
    function poner(accion, fn) {
      const ms = sesion();
      if (!ms || rechazadas.has(accion) || (!fn && !puestas.has(accion)) || (fn && puestas.has(accion))) return;
      try {
        ms.setActionHandler(accion, fn);
        if (fn) { puestas.add(accion); vivos.acciones++; } else { puestas.delete(accion); vivos.acciones--; }
      } catch (_) {
        // El navegador no la admite: se omite (y no se vuelve a intentar en esta sesión).
        rechazadas.add(accion);
        if (puestas.delete(accion)) vivos.acciones--;
      }
    }
    const leer = () => base.leer();
    const desplazamiento = d => Number.isFinite(d?.seekOffset) && d.seekOffset > 0 ? d.seekOffset : cfg.paso;
    const MANEJADORES = {
      play: () => { const s = leer(); if (s.cinta && s.estado !== 'error') base.reproducir(); },
      pause: () => base.pausa(),
      previoustrack: () => { const s = leer(); if (s.cinta && s.indice > 0) base.pista(s.indice - 1); },
      nexttrack: () => { const s = leer(); if (s.cinta && s.indice + 1 < s.cinta.pistas.length) base.pista(s.indice + 1); },
      seekbackward: d => { const s = leer(); if (s.duracion > 0) base.buscar(Math.max(0, s.tiempo - desplazamiento(d))); },
      seekforward: d => { const s = leer(); if (s.duracion > 0) base.buscar(Math.min(s.duracion, s.tiempo + desplazamiento(d))); },
      seekto: d => { const s = leer(); if (s.duracion > 0 && Number.isFinite(d?.seekTime)) base.buscar(Math.max(0, Math.min(s.duracion, d.seekTime))); },
    };
    function retirar() {
      for (const a of [...puestas]) poner(a, null);
      const ms = sesion();
      if (ms && (firmaMeta || estadoSesion !== 'none')) {
        try { ms.metadata = null; } catch (_) {}
        try { ms.playbackState = 'none'; } catch (_) {}
        try { ms.setPositionState?.(); } catch (_) {}
      }
      firmaMeta = firmaPos = ''; estadoSesion = 'none';
    }
    function audio(s) {
      const ms = sesion();
      if (!ms || vida.signal.aborted) return;
      if (!s.cinta || s.estado === 'vacia') { retirar(); return; }
      const pistas = s.cinta.pistas, pista = pistas[s.indice];
      const meta = [s.cinta.lugar, s.cinta.rev, s.cinta.titulo, s.indice, pista?.titulo].join('|');
      if (meta !== firmaMeta && typeof MediaMetadata === 'function') {
        firmaMeta = meta;
        // Lo que escribió la persona: la pista y, debajo, el título del soporte. Sin carátula.
        try { ms.metadata = new MediaMetadata({ title: pista?.titulo || s.cinta.titulo, artist: s.cinta.titulo, album: s.cinta.titulo, artwork: [] }); } catch (_) {}
      }
      poner('play', MANEJADORES.play); poner('pause', MANEJADORES.pause);
      poner('seekbackward', MANEJADORES.seekbackward); poner('seekforward', MANEJADORES.seekforward);
      poner('previoustrack', s.indice > 0 ? MANEJADORES.previoustrack : null);
      poner('nexttrack', s.indice + 1 < pistas.length ? MANEJADORES.nexttrack : null);
      const dur = s.duracion;
      poner('seekto', Number.isFinite(dur) && dur > 0 ? MANEJADORES.seekto : null);
      // Sólo lo confirmado: «espera» no cambia nada; «cargando» aún no tiene posición.
      const nuevo = s.estado === 'marcha' ? 'playing' : ['pausa','lista','fin','error','cargando'].includes(s.estado) ? 'paused' : estadoSesion;
      if (nuevo !== estadoSesion) { estadoSesion = nuevo; try { ms.playbackState = nuevo; } catch (_) {} }
      if (['marcha','pausa','lista','fin'].includes(s.estado) && Number.isFinite(dur) && dur > 0 && Number.isFinite(s.tiempo)) {
        const position = Math.max(0, Math.min(dur, s.tiempo));
        const firma = [dur, Math.round(position * 4), s.estado].join('|');
        if (firma !== firmaPos) {
          firmaPos = firma;
          try { ms.setPositionState?.({ duration: dur, playbackRate: 1, position }); } catch (_) {}
        }
      }
    }
    function destruir() {
      if (vida.signal.aborted) return;
      cerrando = true;
      salir();
      retirar();
      for (const n of [...timers.keys()]) parar(n);
      vida.abort();
      vivos.instancias--;
    }
    return {
      entrar, salir, alternar: () => elegida ? salir() : entrar(), activa: () => elegida, atenuada: () => atenuada,
      hora, verse, vuelta, enVuelta: () => performance.now() < vueltaHasta, colocado, audio, destruir,
      datos: () => ({ elegida, atenuada, visible, pantalla, hora: elegida ? hora() : null,
        desplazamiento: orbita < 0 ? null : ORBITA[orbita].slice(), acciones: [...puestas].sort(), rechazadas: [...rechazadas].sort(),
        estado: estadoSesion, temporizadores: timers.size }),
    };
  }
  window.flipSonoMesa = { cfg, crear, vivos: () => ({ ...vivos }), ACCIONES };
})();
