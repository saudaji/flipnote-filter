// Un elemento y una asociación al grafo por inserción. Sólo la salida pasa por volumen.
(() => {
  'use strict';
  function crear(notificar) {
    let cinta, medio, contexto, fuente, analizador, salida, url, eventos;
    let indice = 0, estado = 'vacia', volumen = .77, carga = 0, orden = 0;
    let busca = null, aviso = '', muestras, nivel = 0, ultimo = 0;
    const propios = new Map();   // analizadores que pide un aparato, por tamaño, del grafo de esta inserción
    const duracion = () => Number.isFinite(medio?.duration) ? medio.duration : 0;
    const tiempo = () => busca ?? medio?.currentTime ?? 0;
    const leer = () => ({ cinta, indice, estado, volumen, aviso, tiempo: tiempo(), duracion: duracion() });
    function cambiar(s, texto = '') {
      estado = s; aviso = texto;
      if (s !== 'marcha') nivel = 0;
      notificar(leer());
    }
    function rms(now) {
      if (estado !== 'marcha' || contexto?.state !== 'running' || !analizador) return 0;
      analizador.getFloatTimeDomainData(muestras);
      let sum = 0;
      for (let i = 0; i < muestras.length; i++) sum += muestras[i] * muestras[i];
      const value = Math.min(1, Math.sqrt(sum / muestras.length) * 3.5);
      const dt = Math.min(100, Math.max(0, now - ultimo));
      ultimo = now;
      nivel += (value - nivel) * (1 - Math.exp(-dt / (value > nivel ? 28 : 95)));
      return nivel < .001 ? 0 : nivel;
    }
    function soltarPista() {
      orden++; carga++;
      eventos?.abort(); eventos = null;
      if (medio) { medio.pause(); medio.removeAttribute('src'); medio.load(); }
      if (url) URL.revokeObjectURL(url);
      url = null; busca = null;
    }
    function expulsar() {
      soltarPista();
      for (const nodo of [fuente, analizador, salida, ...propios.values()]) nodo?.disconnect();
      propios.clear();
      if (contexto) {
        contexto.onstatechange = null;
        contexto.close().catch(() => {});
      }
      medio = contexto = fuente = analizador = salida = muestras = cinta = null;
      indice = 0;
      cambiar('vacia');
    }
    function pausa(texto = '') {
      if (!medio || !['marcha','espera'].includes(estado)) return;
      orden++; medio.pause();
      cambiar('pausa', texto);
    }
    function grafo() {
      if (fuente) return;
      contexto = new (window.AudioContext || window.webkitAudioContext)();
      analizador = contexto.createAnalyser();
      analizador.fftSize = 2048;
      analizador.smoothingTimeConstant = .18;   // (sólo toca la lectura de frecuencias: el medidor de la Muesca)
      muestras = new Float32Array(analizador.fftSize);
      salida = contexto.createGain();
      salida.gain.value = volumen;
      fuente = contexto.createMediaElementSource(medio);
      fuente.connect(analizador);
      fuente.connect(salida);
      salida.connect(contexto.destination);
      contexto.onstatechange = () => {
        if (contexto && contexto.state !== 'running' && estado === 'marcha') pausa('PULSA REPRODUCIR PARA CONTINUAR');
      };
    }
    function volumenA(x) {
      volumen = Math.max(0, Math.min(1, x));
      if (salida) salida.gain.setTargetAtTime(volumen, contexto.currentTime, .012);
      notificar(leer());
    }
    function buscar(t) {
      if (!duracion() || !Number.isFinite(t)) return;
      medio.currentTime = Math.max(0, Math.min(duracion(), t));
      if (estado === 'fin') cambiar('pausa');
      else notificar(leer());
    }
    async function reproducir() {
      if (!medio || !url || !['lista','pausa','fin'].includes(estado)) return;
      if (estado === 'fin') medio.currentTime = 0;
      const token = ++orden;
      cambiar('espera');
      try {
        grafo();
        // Las dos operaciones nacen en el gesto, antes de la primera espera.
        await Promise.all([contexto.resume(), medio.play()]);
        if (token === orden && !medio.paused && contexto.state === 'running') cambiar('marcha');
      } catch (_) {
        if (token !== orden || estado === 'error') return;
        medio.pause();
        cambiar('lista', 'PULSA REPRODUCIR PARA INTENTARLO DE NUEVO');
      }
    }
    async function cargar(i, continuar, posicion = 0) {
      soltarPista();
      const turno = carga;
      indice = i;
      busca = posicion;
      cambiar('cargando');
      try {
        const archivo = await flipSonoEstante.pista(cinta, i);
        if (turno !== carga) return;
        eventos = new AbortController();
        const escuchar = (tipo, fn) => medio.addEventListener(tipo, () => {
          if (turno !== carga || medio.currentSrc && medio.currentSrc !== url) return;
          fn();
        }, { signal: eventos.signal });
        escuchar('loadedmetadata', () => {
          if (busca && duracion()) medio.currentTime = Math.min(busca, duracion());
          busca = null;
          if (estado === 'cargando') {
            cambiar('lista');
            if (continuar) reproducir();
          }
        });
        escuchar('durationchange', () => notificar(leer()));
        escuchar('seeked', () => notificar(leer()));
        escuchar('waiting', () => { if (!medio.paused && estado === 'marcha') cambiar('espera'); });
        escuchar('playing', () => {
          if (!medio.paused && estado === 'espera' && contexto?.state === 'running') cambiar('marcha');
        });
        escuchar('pause', () => {
          if (medio.paused && !medio.ended && ['marcha','espera'].includes(estado)) pausa();
        });
        escuchar('ended', () => {
          if (!medio.ended || !['marcha','espera'].includes(estado)) return;
          if (indice + 1 < cinta.pistas.length) cargar(indice + 1, true);
          else cambiar('fin');
        });
        escuchar('error', () => {
          if (medio.error) { orden++; cambiar('error', 'NO SE PUEDE LEER LA PISTA. VUELVE A ELEGIRLA'); }
        });
        url = URL.createObjectURL(archivo);
        medio.src = url;
        medio.load();
      } catch (_) {
        if (turno === carga) cambiar('error', 'FALTA LA PISTA. VUELVE A ELEGIRLA');
      }
    }
    function insertar(item, i = 0, t = 0) {
      expulsar();
      cinta = item;
      medio = new Audio();
      medio.preload = 'auto';
      return cargar(item.pistas[i] ? i : 0, false, t);
    }
    // Otra pista del mismo soporte, sin rehacer la salida (la computadora: lista, anterior y siguiente).
    // Otra pista del mismo soporte con el mismo elemento y grafo. Sin segundo argumento, sigue sonando si sonaba.
    function pista(i, continuar = ['marcha','espera'].includes(estado)) {
      if (!medio || !cinta?.pistas[i] || estado === 'error') return;
      return cargar(i, !!continuar);
    }
    function alto() {
      if (!medio) return;
      if (indice || estado === 'cargando' || estado === 'error') return cargar(0, false);
      orden++; medio.pause(); medio.currentTime = 0; cambiar('lista');
    }
    // Potencia por frecuencia del mismo analizador (dB); devuelve la tasa de muestreo, 0 si no suena.
    function espectro(destino) {
      if (estado !== 'marcha' || contexto?.state !== 'running' || !analizador) return 0;
      analizador.getFloatFrequencyData(destino);
      return contexto.sampleRate;
    }
    // Un analizador propio de n muestras, sin suavizado, sobre la misma fuente (null hasta la primera marcha).
    function analizar(n) {
      if (!fuente) return null;
      let a = propios.get(n);
      if (!a) {
        a = contexto.createAnalyser();
        a.fftSize = n; a.smoothingTimeConstant = 0;
        fuente.connect(a); propios.set(n, a);
      }
      return a;
    }
    return { leer, rms, espectro, insertar, reproducir, pausa, alto, volumenA, buscar, expulsar, pista, analizar, analizador: () => analizador || null };
  }
  window.flipSonoAudio = { crear };
})();
