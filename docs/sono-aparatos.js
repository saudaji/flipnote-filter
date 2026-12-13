// SONO local. Ningún permiso de captura, recurso o manejador fuera de la vista del aparato.
// Un solo estado musical (soporte, ritual, transporte, estante) y un aparato a la vista. Cada aparato vive
// en su archivo (APARATOS) y se registra con flipSonoAparatos.registrar(def); el base lo carga al mostrarlo
// y suelta su código, sus lienzos y sus teclas al cambiar de aparato o al salir. Contrato en registrar().
(() => {
  'use strict';
  const marca = 'flip.sono.cinta', marcaAparato = 'flip.sono.aparato';
  // Los aparatos que ya funcionan, en el orden del selector. El primero abre la primera vez.
  const APARATOS = { casetera: 'sono-casete.js', estereo: 'sono-estereo.js', computadora: 'sono-computadora.js', tocadiscos: 'sono-tocadiscos.js', muesca: 'sono-muesca.js' };
  const registro = {}, cargas = {};
  let actual, memoria;
  const colores = ['#ba351b','#25745d','#2f568e','#cc9020','#784475','#343437'];
  const mib = n => (Math.ceil(n / 104857.6) / 10).toFixed(1) + ' MIB';
  const dos = n => String(n).padStart(2, '0');
  function reloj(segs) {
    const n = Math.max(0, Math.floor(segs));
    return dos(Math.floor(n / 60) % 100) + ':' + dos(n % 60);
  }
  function ultimo() {
    try { const id = localStorage.getItem(marcaAparato); if (APARATOS[id]) return id; } catch (_) {}
    return Object.keys(APARATOS)[0];
  }
  // El archivo de un aparato se pide al mostrarlo. Al soltarlo se retiran su nodo y su registro.
  function cargar(id) {
    if (registro[id]) return Promise.resolve(registro[id]);
    if (cargas[id]) return cargas[id];
    return cargas[id] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = './' + APARATOS[id]; s.async = false; s.dataset.sonoAparato = id;
      s.onload = () => { delete cargas[id]; registro[id] ? resolve(registro[id]) : reject(Error('NO CARGÓ ' + APARATOS[id])); };
      s.onerror = () => { delete cargas[id]; s.remove(); reject(Error('NO CARGÓ ' + APARATOS[id])); };
      document.head.append(s);
    });
  }
  function soltarCodigo(id) {
    if (cargas[id]) return;
    delete registro[id];
    for (const s of document.querySelectorAll('script[data-sono-aparato="' + id + '"]')) s.remove();
  }
  // MESA y los mandos de pantalla bloqueada (sono-mesa.js): se pide al entrar a SONO y se queda, como este archivo.
  let cargaMesa;
  function cargarMesa() {
    if (window.flipSonoMesa) return Promise.resolve();
    return cargaMesa || (cargaMesa = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = './sono-mesa.js'; s.async = false; s.dataset.sonoCodigo = 'mesa';
      s.onload = () => { cargaMesa = null; window.flipSonoMesa ? resolve() : reject(Error('NO CARGÓ sono-mesa.js')); };
      s.onerror = () => { cargaMesa = null; s.remove(); reject(Error('NO CARGÓ sono-mesa.js')); };
      document.head.append(s);
    }));
  }
  function crear() {
    const vida = new AbortController();
    const on = (node, event, fn, opts = {}) => node.addEventListener(event, fn, { ...opts, signal: vida.signal });
    const $ = id => document.getElementById(id);
    const elemento = (tag, padre, texto, clase) => {
      const e = document.createElement(tag);
      if (texto != null) e.textContent = texto;
      if (clase) e.className = clase;
      padre.append(e);
      return e;
    };
    const boton = (padre, titulo, fn, id) => {
      const b = elemento('button', padre, titulo);
      b.type = 'button';
      if (id) b.id = id;
      b.onclick = fn;
      return b;
    };
    const enfocar = b => b?.focus({preventScroll:true});
    const root = elemento('section', document.body);
    root.id = 'sonoPlayer';
    const nav = elemento('nav', $('shellTop'));
    nav.id = 'sonoNav';
    nav.setAttribute('aria-label','MÚSICA');
    // La tecla de la máquina: silueta y nombre del aparato a la vista; abre el selector en el estante.
    const maquinaTecla = document.createElement('button');
    maquinaTecla.type = 'button'; maquinaTecla.id = 'sonoAparato';
    maquinaTecla.onclick = () => selector();
    $('shellTop').insertBefore(maquinaTecla, nav);
    const shelf = boton(nav, 'CINTAS', () => enMano() ? avanzar() : abrir(), 'sonoCintas');
    boton(nav, 'ONDAS', () => flipShell.goModule('sono', false), 'sonoOndas');
    boton(nav, 'ESCENAS', () => flipShell.goModule('wmp'), 'sonoEscenas');
    const full = boton(nav, '', () => ampliar(true), 'sonoAmpliar');
    full.innerHTML = flipShell.icon('full');
    // MESA, al final de la barra (fuera de #sonoNav, como la tecla del aparato): la presentación de escucha.
    const mesaTecla = document.createElement('button');
    mesaTecla.type = 'button'; mesaTecla.id = 'sonoMesa';
    mesaTecla.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="3" y="6.5" width="18" height="10" rx="2"/><path d="M8.5 9.5v4M11 10.5v.1M11 12.6v.1M13.5 9.5h2v4h-2M6 16.5l-1 3M18 16.5l1 3"/></svg><span>MESA</span>';
    mesaTecla.setAttribute('aria-label', 'MESA'); mesaTecla.title = 'MESA';
    mesaTecla.onclick = () => cargarMesa().then(() => { if (esActual()) (mesa || iniciarMesa())?.entrar(); }, e => aviso(e.message));
    $('shellTop').append(mesaTecla);
    const input = elemento('input', root);
    input.type = 'file'; input.multiple = true; input.accept = 'audio/*'; input.hidden = true; input.id = 'sonoArchivosInput';
    const add = boton(root, '+ ARCHIVOS', () => elegir(), 'sonoArchivos');
    const mensaje = elemento('output', root);
    mensaje.id = 'sonoAviso'; mensaje.setAttribute('aria-live','polite');
    const hoja = elemento('dialog', root);
    hoja.id = 'sonoEstante';
    const esActual = () => !vida.signal.aborted;
    // paso: 0 vacío, 1…n ritual con el soporte en la mano, n+1 dentro de la máquina (def.puertas).
    let item = null, paso = 0, estado, slots = Array(6).fill(null), resto = false;
    let presion = '', avance = null, gesto, indiceElegido, tarea, pagina = 0, cambio = 0;
    let minuto, apagado = false, detenido = false, ultimaAlerta, porAtras = false;
    let def = null, maquina = null, canvas = null, keys = {}, montaje = 0, aparato = ultimo();
    let flujo = null;   // la entrada de archivos en curso (ver avisarEntrada)
    const audio = flipSonoAudio.crear(cambioAudio);
    estado = audio.leer();
    // MESA (sono-mesa.js) sólo cambia la presentación; la música sigue en este mismo transporte.
    let mesa = null;
    const enMesa = () => !!mesa?.activa();
    function iniciarMesa() {
      if (mesa || !esActual() || !window.flipSonoMesa) return mesa;
      mesa = flipSonoMesa.crear({
        root, mesaTecla, pedir, mandos, enfocar, apagado: () => apagado, redimensionar: () => maquina?.redimensionar(),
        leer: () => audio.leer(),
        reproducir: () => mando.reproducir(), pausa: () => mando.pausa(),
        buscar: t => mando.buscar(t), pista: i => mando.pista(i),
        antesDeEntrar() { cerrar(); if (ampliado()) ampliar(false); },
        focoMesa: () => item ? maquina?.foco(paso) : null,
        // El reloj del aparato es su tecla «counter»: lo que queda con luz al atenuar.
        relojCaja() {
          const b = keys.counter;
          if (!b || b.hidden || !b.getClientRects().length) return null;
          const r = b.getBoundingClientRect();
          return r.width && r.height ? r : null;
        },
      });
      mesa.verse(!apagado); mesa.audio(audio.leer());
      return mesa;
    }
    const dentro = () => !!def && paso === def.puertas.length - 1;
    const enMano = () => !!def && paso > 0 && paso < def.puertas.length - 1;
    const puerta = () => def ? def.puertas[paso] : '';
    const ampliado = () => document.body.classList.contains('sono-ampliado');
    const T = () => def?.textos || { estante:'CINTAS', soporte:'CINTA', este:'ESTA CINTA', leyendo:'LEYENDO LA CINTA',
      reproducir:'PULSA REPRODUCIR', intactas:'TUS CINTAS SIGUEN INTACTAS' };
    const estante = () => flipSonoEstante.de(aparato);
    const origen = c => c?.aparato || 'casetera';
    const prestado = () => !!item && origen(item) !== aparato;
    // Lo que el aparato puede leer del estado común, sin tocarlo.
    function vista() {
      return { item, paso, puerta: puerta(), dentro: dentro(), enMano: enMano(), transporte: estado, detenido, resto,
        ampliado: ampliado(), presion, avance, volumen: estado.volumen, prestado: prestado() };
    }
    // Las órdenes que el aparato puede dar. El estado musical sólo cambia por aquí.
    const mando = {
      vista, pedir, aviso, abrir, ampliar,
      get teclas() { return keys; },
      refrescar() { mandos(); pedir(); },
      leer: () => audio.leer(),
      colocar(areas, p) {
        delete root.dataset.listo;
        const pon = (b, {x,y,w,h}) => {
          b.style.left = (p.left+(x+w/2)*p.k)+'px';
          b.style.top = (p.top+(y+h/2)*p.k)+'px';
          b.style.width = Math.max(44,w*p.k)+'px';
          b.style.height = Math.max(44,h*p.k)+'px';
        };
        for (const [id, b] of Object.entries(keys)) if (areas[id]) pon(b, areas[id]);
        const zona = areas.archivos || areas[def.puerta];
        add.style.left = (p.left+(zona.x+zona.w/2)*p.k)+'px';
        add.style.top = (p.top+(zona.y+zona.h/2)*p.k)+'px';
        mesa?.colocado();
      },
      avanzar, preparar, expulsar() { preparar(null); abrir(); },
      // Lo que mueve un medidor de frecuencias (la Muesca).
      espectro: destino => audio.espectro(destino),
      reproducir() {
        if (estado.estado === 'error') editar(item);
        else if (estado.estado === 'cargando') aviso(T().leyendo);
        else if (estado.estado === 'fin' && estado.indice) { audio.alto(); aviso(T().reproducir+' PARA VOLVER AL INICIO'); }
        else audio.reproducir();
      },
      alternar() { if (estado.estado === 'pausa') audio.reproducir(); else audio.pausa(); },
      pausa() { audio.pausa(); },
      alto() { detenido = true; audio.alto(); },
      buscar(t) { detenido = false; audio.buscar(t); },
      // Confirma una preselección sin despertar (el mismo camino que mantener AVANZAR y soltar).
      saltar(t) { audio.buscar(t); },
      despertar() { detenido = false; mandos(); pedir(); },
      // En MESA el reloj da la hora: pulsarlo enseña el tiempo de la pista un momento (otra vez, el restante).
      contador() {
        if (enMesa()) { if (mesa.enVuelta()) resto = !resto; mesa.vuelta(); }
        else resto = !resto;
        detenido = false; mandos(); pedir();
      },
      volumen(v) { audio.volumenA(v); },
      preseleccion(t) { avance = t; pedir(); },
      enfocar,
      // Para la computadora: su visual lee el analizador del transporte; su lista salta de pista; su
      // Biblioteca elige archivos para un lugar y edita un soporte con las mismas vistas del estante.
      // (sin tamaño, el analizador común; con tamaño, uno propio sin suavizado: el oído de graves del estéreo)
      analizador: n => n ? audio.analizar(n) : audio.analizador(),
      pista(i, continuar) { detenido = false; audio.pista(i, continuar); },
      elegir, editar,
      // Para un aparato con apariencias (la computadora): la salida de MESA que dibuja, y la fase de la entrada
      // que enseñaba en su dibujo pasa al diálogo de siempre cuando deja de poder enseñarla (otra apariencia).
      salirMesa() { mesa?.salir(); },
      entradaAlDialogo() {
        const f = flujo;
        if (!f || hoja.open || !f.dialogo) return;
        // (la fase sigue siendo la misma: su tarea conserva su turno de vista)
        const turno = pagina;
        flujo = null; f.dialogo(); pagina = turno; flujo = f;
        if (f.fase === 'leyendo') f.barra?.(f.fraccion);
      },
    };
    function ampliar(si) {
      if (si) mesa?.salir();   // ampliar y MESA son acciones distintas
      document.body.classList.toggle('sono-ampliado',si);
      mandos(); enfocar(si ? (item ? keys[def?.puerta] : add) : full);
      maquina?.redimensionar();
    }
    function aviso(texto) {
      clearTimeout(ultimaAlerta);
      texto = texto && def ? texto.replace('PULSA REPRODUCIR', T().reproducir) : texto;
      mensaje.textContent = texto;
      if (texto) ultimaAlerta = setTimeout(() => { mensaje.textContent=''; }, 3600);
    }
    function mandos() {
      const E = T().estante;
      root.dataset.aparato = aparato;
      if (def) root.dataset.puerta = puerta();
      root.dataset.transporte = estado.estado;
      root.setAttribute('aria-label', def?.nombre || aparato.toUpperCase());
      hoja.setAttribute('aria-label', E);
      full.setAttribute('aria-label','AMPLIAR ' + (def?.nombre || aparato.toUpperCase()));
      mesaTecla.setAttribute('aria-pressed', String(enMesa()));
      add.hidden = !!item || enMesa();
      const { leyenda } = maquina?.mandos(vista()) || {};
      if (keys.volume) keys.volume.setAttribute('aria-valuenow',Math.round(estado.volumen*100));
      // El mismo gesto que admite el aparato queda escrito en la barra, sin tapar el mecanismo.
      shelf.textContent = enMano() ? leyenda : prestado() ? E+' · P' : item?.temporal ? E+' · T' : item ? E+' '+dos(item.lugar) : E;
      shelf.setAttribute('aria-label',enMano() ? leyenda : item ?
        E+' · '+item.titulo+' · '+(estado.indice+1)+' DE '+item.pistas.length+(prestado() ? ' · PRÉSTAMO' : '') : E);
    }
    function cambioAudio(s) {
      if (!esActual()) return;
      estado = s;
      if (s.aviso) aviso(s.aviso);
      if (s.estado === 'marcha') detenido = false;
      mandos(); pedir();
      mesa?.audio(s);
    }
    function pedir() {
      if (!apagado && esActual()) scheduleFrame(cuadro);
    }
    function cuadro(now) {
      if (apagado || !esActual() || document.hidden || !maquina) return;
      const s = audio.leer(), tiempo = avance ?? s.tiempo;
      const noche = dentro() && (detenido || s.estado === 'fin');
      const date = noche ? new Date() : null;
      // En MESA el reloj del aparato da la hora (sin segundos), salvo la vuelta al pulsarlo.
      const hora = enMesa() ? mesa.hora() : null;
      const display = hora && !mesa.enVuelta() ? hora : noche ? dos(date.getHours())+':'+dos(date.getMinutes()) : reloj(resto ? s.duracion-tiempo : tiempo);
      const sigue = maquina.pintar({...s, tiempo, item, puerta: puerta(), paso, noche, display, presion, avance, beat: audio.rms(now),
        mesa: hora ? { hora, atenuada: mesa.atenuada() } : null});
      if (!root.dataset.listo && maquina.datos().ready) root.dataset.listo = 'si';
      if (s.estado === 'marcha' || sigue) pedir();
      else if (noche) {
        clearTimeout(minuto);
        minuto = setTimeout(pedir,60050-date.getSeconds()*1000-date.getMilliseconds());
      }
    }
    function visibilidad() {
      const body = document.body;
      if (!$('shellLauncher').classList.contains('is-open')) porAtras = false;
      apagado = document.hidden || hoja.open || $('shellLauncher').classList.contains('is-open') ||
        body.matches('.is-resting,.reposo-pronto,[data-sono-atenuado]');
      if (apagado) {
        if (gesto) soltar(null,true);
        cancelFrame(cuadro); clearTimeout(minuto);
      }
      maquina?.suspender(apagado);
      mesa?.verse(!apagado);
      if (!apagado) pedir();
    }
    function recordar() {
      const s = audio.leer();
      memoria = item && dentro() ? { lugar:item.lugar, rev:item.rev, indice:s.indice, tiempo:s.tiempo } : null;
      if (memoria && origen(item) !== 'casetera') memoria.aparato = origen(item);
      try {
        if (memoria && !item.temporal) localStorage.setItem(marca, JSON.stringify(memoria));
        else localStorage.removeItem(marca);
      } catch (_) {}
    }
    function preparar(c) {
      if (ampliado()) ampliar(false);
      cambio++; item = c; paso = c ? 1 : 0;
      detenido = resto = false;
      audio.expulsar();
      recordar(); mandos(); cerrar(); pedir();
      enfocar(c ? maquina?.foco(1) : add);
    }
    // Un paso del ritual. Al llegar dentro de la máquina, el soporte entra al transporte.
    function avanzar() {
      if (!enMano()) return;
      paso++;
      if (dentro()) { audio.insertar(item); recordar(); }
      // Primero las teclas del paso nuevo (una tecla deshabilitada no toma el foco), después el foco.
      mandos(); enfocar(maquina?.foco(paso)); pedir();
    }
    // Teclas del aparato: el base pone el puntero, la captura y el clic; el aparato decide qué significa.
    function soltar(e,cancelado) {
      if (!gesto || e && e.pointerId!==gesto.id) return;
      const g = gesto, b = keys[g.tecla];
      clearTimeout(g.timer);
      const usado = maquina?.gesto?.(cancelado ? 'cancelar' : 'soltar', g);
      if (!cancelado && usado && b) b.dataset.omitir='si';
      if (cancelado) {
        if (b) b.dataset.omitir='si';
        if (g.tecla==='volume') audio.volumenA(g.valor);
      }
      avance=null; presion=''; gesto=null; pedir();
    }
    function teclas(lista) {
      for (const [id,label] of Object.entries(lista)) {
        const b = keys[id] = document.createElement('button');
        b.type = 'button';
        b.className = 'sonoPieza';
        b.dataset.tecla = id;
        b.setAttribute('aria-label',label);
        b.title = label;
        b.onclick = e => maquina?.pulsar(id, e);
        root.insertBefore(b, add);
        on(b,'pointerdown',e=>{
          if (gesto || e.button!==0) return;
          delete b.dataset.omitir;
          b.setPointerCapture(e.pointerId);
          gesto={tecla:id,id:e.pointerId,x:e.clientX,y:e.clientY,t0:performance.now(),
            valor:id==='volume'?estado.volumen:audio.leer().tiempo};
          maquina?.gesto?.('inicio', gesto, e);
          presion=id; pedir();
        });
        on(b,'pointermove',e=>{
          if (!gesto || e.pointerId !== gesto.id) return;
          const dx=e.clientX-gesto.x, dy=e.clientY-gesto.y;
          if (gesto.tecla==='volume') audio.volumenA(gesto.valor + (dx-dy)/150);
          maquina?.gesto?.('mover', gesto, e, dx, dy);
        });
        on(b,'pointerup',e=>soltar(e,false));
        on(b,'pointercancel',e=>soltar(e,true));
        on(b,'lostpointercapture',e=>soltar(e,true));
        on(b,'click',e=>{
          if (b.dataset.omitir && e.detail) { delete b.dataset.omitir; e.stopImmediatePropagation(); }
        },{capture:true});
        on(b,'keydown',e=>{
          if (id==='volume') {
            const v=estado.volumen;
            const n={ArrowUp:v+.05,ArrowRight:v+.05,ArrowDown:v-.05,ArrowLeft:v-.05,Home:0,End:1}[e.key];
            if (n!==undefined) { e.preventDefault();audio.volumenA(n); }
          } else maquina?.teclado?.(id, e);
        });
      }
      if (keys.volume) {
        keys.volume.setAttribute('role','slider');
        keys.volume.setAttribute('aria-valuemin','0'); keys.volume.setAttribute('aria-valuemax','100');
      }
    }
    // Monta el aparato a la vista. La música no se toca: el soporte dentro sigue dentro, el de la mano
    // vuelve al primer paso del nuevo ritual.
    async function montar(id) {
      const turno = ++montaje;
      aparato = id;
      mandos();
      let nuevo;
      try { nuevo = await cargar(id); }
      catch (e) { if (esActual() && turno === montaje) aviso(e.message); return; }
      if (!esActual() || turno !== montaje) { if (!esActual() || id !== aparato) soltarCodigo(id); return; }
      def = nuevo;
      const pasos = def.puertas.length - 1;
      paso = !item ? 0 : paso >= pasos || audio.leer().cinta ? pasos : 1;
      canvas = document.createElement('canvas');
      canvas.id = def.lienzo; canvas.className = 'sonoLienzo';
      canvas.setAttribute('aria-hidden','true');
      root.prepend(canvas);
      teclas(def.teclas);
      maquina = def.crear(canvas, mando);
      size.observe(canvas);
      on(canvas,'click',()=>{ if (ampliado()) ampliar(false); });
      root.dataset.aparato = id;
      mandos(); visibilidad();
      const foco = document.activeElement;
      if (item && (foco === add || foco === document.body || foco === maquinaTecla || !foco)) enfocar(maquina.foco(paso));
      if (!slots.some(Boolean)) estante().lista().then(s => { if (esActual() && turno === montaje) slots = s; }, () => {});
    }
    function desmontar() {
      soltarEntrada();
      if (gesto) soltar(null,true);
      montaje++;
      if (maquina) { size.unobserve(canvas); maquina.destruir(); }
      for (const b of Object.values(keys)) b.remove();
      canvas?.remove();
      if (def) soltarCodigo(def.id);
      def = maquina = canvas = null; keys = {};
      delete root.dataset.listo;
    }
    async function cambiar(id) {
      if (!APARATOS[id]) return;
      cerrar();
      if (id === aparato && def) { enfocar(maquinaTecla); return; }
      if (ampliado()) document.body.classList.remove('sono-ampliado');
      try { localStorage.setItem(marcaAparato, id); } catch (_) {}
      desmontar();
      slots = Array(6).fill(null);
      pintarMaquina(id);
      await montar(id);
      if (esActual() && !item) enfocar(add);
    }
    // Siluetas propias, dibujadas aquí para no cargar un aparato sólo para enseñarlo.
    const SILUETAS = {
      casetera: '<rect x="2.5" y="5.5" width="19" height="13" rx="2"/><circle cx="8.5" cy="11" r="2.4"/><circle cx="15.5" cy="11" r="2.4"/><path d="M6 18.5l1.5-3h9l1.5 3"/>',
      estereo: '<rect x="1.8" y="6" width="20.4" height="12" rx="1.6"/><circle cx="6" cy="12" r="2.7"/><path d="M10 8.7h9.4"/><rect x="10" y="10.6" width="9.4" height="4.9" rx=".6"/>',
      tocadiscos: '<rect x="2.5" y="4.5" width="19" height="15" rx="1.6"/><circle cx="10" cy="12" r="5.6"/><circle cx="10" cy="12" r="1"/><path d="M18.4 6.8v6.4l-3.2 2.6"/>',
      computadora: '<rect x="2.5" y="3.5" width="19" height="13.5" rx="1.6"/><path d="M2.5 7h19M9.5 21h5M12 17v4M10.4 9.6v4.6l3.8-2.3z"/>',
      muesca: '<rect x="2.5" y="4.5" width="19" height="15" rx="2.2"/><path d="M5.3 7.6H9.6L11.2 9.2V16.4H5.3V13.4A1.3 1.3 0 0 0 5.3 10.8Z"/><circle cx="16.4" cy="12.8" r="3.3"/><circle cx="16.4" cy="12.8" r=".9"/>',
    };
    const NOMBRES = { casetera: 'CASETERA', estereo: 'ESTÉREO', computadora: 'COMPUTADORA', tocadiscos: 'TOCADISCOS', muesca: 'MUESCA' };
    function pintarMaquina(id) {
      maquinaTecla.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        SILUETAS[id] + '</svg><span>' + NOMBRES[id] + '</span>';
      maquinaTecla.setAttribute('aria-label', 'APARATO · ' + NOMBRES[id]);
      maquinaTecla.title = 'APARATO · ' + NOMBRES[id];
    }
    function selector() {
      cancelar();
      vista_('APARATOS');
      const grid = elemento('div', hoja, null, 'sonoAparatos');
      for (const id of Object.keys(APARATOS)) {
        const b = boton(grid, '', () => cambiar(id));
        b.dataset.aparato = id;
        b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + SILUETAS[id] + '</svg>';
        elemento('span', b, NOMBRES[id]);
        b.setAttribute('aria-pressed', String(id === aparato));
        if (id === aparato) elemento('small', b, 'EN USO');
      }
      enfocar(grid.querySelector('[aria-pressed="true"]') || grid.querySelector('button'));
    }
    function cancelar() {
      tarea?.abort(); tarea=null; pagina++;
      soltarEntrada();
    }
    function cerrar() {
      cancelar();
      if (hoja.open) hoja.close();
      hoja.replaceChildren();
      visibilidad();
    }
    function vista_(titulo) {
      soltarEntrada();   // (otra vista termina la entrada en curso; sus propias fases la apartan antes)
      mesa?.salir();   // MESA es sin barra ni estante: abrir el estante (o el selector) la deja
      pagina++; hoja.replaceChildren();
      const head=elemento('div',hoja,null,'sonoFila');
      elemento('strong',head,titulo);
      boton(head,'VOLVER',cerrar,'sonoVolver');
      if (!hoja.open) hoja.showModal();
      hoja.scrollTop=0;
      visibilidad();
      return pagina;
    }
    function error(e) {
      if (!esActual() || e?.name==='AbortError') return;
      vista_(T().estante);
      elemento('p',hoja,e?.name==='Error'?e.message:'NO SE PUDO LEER EL ESTANTE');
      boton(hoja,'VER '+T().estante,abrir);
    }
    async function abrir() {
      cancelar();
      // Un aparato que guarda el estante dentro de su propio dibujo (la computadora: su Biblioteca) lo recibe ahí.
      if (maquina?.estante) {
        mesa?.salir();   // (el estante dibujado también deja MESA, igual que el diálogo)
        cerrar();
        const turno=pagina;
        try { slots=await estante().lista(); } catch (e) { error(e); return; }
        if (esActual() && turno===pagina) maquina?.estante(slots);
        return;
      }
      const turno=vista_(T().estante);
      try {
        const disponibles=await estante().lista();
        if (!esActual()||pagina!==turno) return;
        slots=disponibles;
        if (prestado()) elemento('p',hoja,'EN LA MÁQUINA: '+item.titulo+' · PRÉSTAMO DE '+(NOMBRES[origen(item)]||'OTRO APARATO')+' '+dos(item.lugar));
        const grid=elemento('div',hoja,null,'sonoLomos');
        slots.forEach((c,i)=>{
          const card=elemento('div',grid,null,'sonoLomo');
          card.style.setProperty('--tinta',colores[c?.tinta || 0]);
          const b=boton(card,'',()=>c?preparar(c):elegir(i+1));
          b.dataset.lugar=i+1;
          elemento('b',b,dos(i+1));
          elemento('span',b,c?c.titulo:'+ ARCHIVOS');
          if (c) {
            elemento('small',b,c.pistas.length+(c.pistas.length===1?' PISTA':' PISTAS')+(c.temporal?' · ESTA SESIÓN':''));
            if (item && origen(item)===origen(c) && item.lugar===c.lugar) {
              b.onclick=()=>{cerrar();enfocar(keys[def?.puerta])};
              elemento('small',b,'EN USO');
            }
            boton(card,'EDITAR',()=>editar(c));
          }
        });
        enfocar(grid.querySelector('button'));
      } catch(e) { if (turno===pagina) error(e); }
    }
    function elegir(n) {
      const lugar=n || slots.findIndex(c=>!c)+1;
      if (!lugar) { abrir(); return; }
      indiceElegido=lugar;
      input.value='';
      // El selector nativo debe pertenecer al diálogo cuando éste es modal.
      (hoja.open?hoja:root).append(input);
      input.click();
    }
    function editar(c) {
      if (!c) return;
      vista_(T().soporte+' '+dos(c.lugar));
      const campos=elemento('div',hoja,null,'sonoFila');
      const nombre=elemento('input',campos);
      nombre.maxLength=40;nombre.value=c.titulo;nombre.setAttribute('aria-label','TÍTULO');
      const tinta=elemento('select',campos);
      tinta.setAttribute('aria-label','TINTA');
      ['ROJO','VERDE','AZUL','OCRE','MORADO','GRIS'].forEach((t,i)=>elemento('option',tinta,t).value=i);
      tinta.value=c.tinta;
      const lista=elemento('div',hoja);
      const orden=c.pistas.map((_,i)=>i);
      function pintarOrden() {
        lista.replaceChildren();
        for (const [i,index] of orden.entries()) {
          const fila=elemento('div',lista,null,'sonoFila');
          elemento('span',fila,dos(i+1)+'  '+c.pistas[index].titulo);
          for (const dir of [-1,1]) {
            const b=boton(fila,dir<0?'↑':'↓',()=>{
              [orden[i],orden[i+dir]]=[orden[i+dir],orden[i]];
              pintarOrden();
              enfocar(lista.children[i+dir].querySelector('button:not(:disabled)'));
            });
            b.setAttribute('aria-label',(dir<0?'SUBIR ':'BAJAR ')+dos(i+1));
            b.disabled=orden[i+dir]===undefined;
          }
        }
      }
      pintarOrden();
      const pie=elemento('div',hoja,null,'sonoFila');
      const enUso=item && origen(item)===origen(c) && item.lugar===c.lugar;
      if (enUso) {
        elemento('span',pie,'EXPULSA PARA EDITAR');
        boton(pie,'EXPULSAR',()=>{ preparar(null); editar(c); });
        for (const b of [...campos.children,...lista.querySelectorAll('button')]) b.disabled=true;
        return;
      }
      boton(pie,'GUARDAR',()=>modificar(signal=>flipSonoEstante.editar(c,nombre.value,+tinta.value,orden,signal)));
      boton(pie,'REELEGIR',()=>elegir(c.lugar));
      boton(pie,'QUITAR',()=>{
        vista_('QUITAR '+T().soporte+' '+dos(c.lugar));
        elemento('p',hoja,'SE QUITA LA COPIA DE '+T().este+'. TUS ARCHIVOS ORIGINALES SE CONSERVAN.');
        boton(hoja,'CONFIRMAR',()=>modificar(signal=>flipSonoEstante.quitar(c,signal)));
      });
    }
    // La barra de una espera: con fracción, lo que va; sin ella, una franja que corre (copiar no avisa cuánto lleva).
    function espera(texto) {
      const p=elemento('p',hoja,texto,'sonoEspera'); p.setAttribute('role','status');
      const barra=elemento('div',hoja,null,'sonoAvance'), tramo=elemento('i',barra);
      barra.setAttribute('role','progressbar');
      return f => {
        if (!barra.isConnected) return;
        const n=Math.max(0,Math.min(100,Math.round(f*100)));
        barra.dataset.medido=''; tramo.style.width=n+'%';
        barra.setAttribute('aria-valuenow',n); p.textContent=texto+' · '+n+' %';
      };
    }
    async function modificar(fn) {
      cancelar(); tarea=new AbortController();
      const turno=vista_('GUARDANDO');
      try { await fn(tarea.signal); if (esActual() && turno===pagina) abrir(); }
      catch(e) { if (turno===pagina) error(e); }
    }
    // ENTRADA DE ARCHIVOS (leer → decidir → copiar, o el error). La enseña el diálogo `hoja`, salvo que el aparato la
    // quiera dentro de su propio dibujo con el gancho opcional maquina.entrada?.(e) → ¿la enseña el aparato?
    //   · Se llama al abrir cada fase, en cada avance de la lectura y una vez con fase null al terminar (se guardó,
    //     se canceló, otra vista, otro aparato o fuera de SONO): el aparato vuelve a su vista normal.
    //   · Lo que devuelve al abrir una fase decide esa fase: verdadero → la base no abre ni pinta su diálogo y el
    //     aparato la enseña (y pide su cuadro); falso, o sin gancho → el diálogo de siempre. En los avances y en
    //     null no cuenta. Si lanza, cuenta como falso.
    //   · e (una foto nueva en cada llamada; archivos y acciones son los mismos durante la entrada, sólo lectura):
    //     fase 'leyendo' | 'confirmar' | 'copiando' | 'error' | null; lugar (1–6);
    //     archivos [{nombre, bytes, duracion?}] del lote, en orden (duracion en segundos desde 'confirmar', si se
    //     pudo medir); bytes, la suma del lote; avance {archivo (índice desde 0), fraccion (0–1 de ese archivo;
    //     los anteriores ya quedaron leídos)} | null, el último de la lectura; fraccion, la de toda la lectura (0–1);
    //     en 'confirmar': titulo, pistas (cuántas), anterior {titulo, temporal} | null, motivo ('' o el aviso, p. ej.
    //       ESPACIO INSUFICIENTE), fallida (viene de una copia que no se guardó), libre (bytes, o null si no se
    //       sabe), copia (bytes nuevos que se copiarán), puede {guardar, sesion}: los botones que el diálogo enseña;
    //     en 'copiando': temporal (ESTA SESIÓN, sin copia al teléfono) y copia; sin porcentaje;
    //     en 'error': mensaje;
    //     acciones {guardar(), sesion(), menos(), cancelar()}: las teclas del diálogo (GUARDAR COPIA o REEMPLAZAR,
    //       ESTA SESIÓN, ELEGIR MENOS, VOLVER). Fuera de su fase, o terminada la entrada, no hacen nada:
    //       guardar y sesion sólo al decidir y si puede lo permite; menos, salvo copiando; cancelar, siempre.
    //   · Escape o Atrás con la entrada en el aparato la cancelan antes que cualquier tecla propia del aparato.
    function avisarEntrada(f) {
      if (!maquina?.entrada||!esActual()) return false;
      try { return !!maquina.entrada(datosEntrada(f)); }
      catch (err) { console.error(err); return false; }
    }
    function datosEntrada(f) {
      const e={fase:f.fase,lugar:f.lugar,archivos:f.archivos,bytes:f.bytes,avance:f.avance&&{...f.avance},fraccion:f.fraccion,acciones:f.acciones};
      const p=f.plan;
      if (f.fase==='confirmar') Object.assign(e,{titulo:p.cinta.titulo,pistas:p.cinta.pistas.length,
        anterior:p.anterior?{titulo:p.anterior.titulo,temporal:!!p.anterior.temporal}:null,motivo:p.motivo||'',fallida:f.fallida,
        libre:p.libre??null,copia:p.bytes,puede:{guardar:!p.motivo&&!f.fallida,sesion:!p.anterior||!!p.anterior.temporal}});
      else if (f.fase==='copiando') Object.assign(e,{temporal:f.temporal,copia:p.bytes});
      else if (f.fase==='error') e.mensaje=f.mensaje;
      return e;
    }
    function nuevaEntrada(lugar,files,t) {
      const f={lugar,archivos:files.map(x=>({nombre:x.name,bytes:x.size})),bytes:files.reduce((n,x)=>n+x.size,0),
        avance:null,fraccion:0,tarea:t,fase:null,plan:null,fallida:false,temporal:false,mensaje:'',barra:null};
      const vale=(...fases)=>flujo===f&&(!fases.length||fases.includes(f.fase));
      f.acciones={
        guardar(){ if (vale('confirmar')&&!f.plan.motivo&&!f.fallida) guardar(f.plan,false); },
        sesion(){ if (vale('confirmar')&&(!f.plan.anterior||f.plan.anterior.temporal)) guardar(f.plan,true); },
        menos(){ if (vale('leyendo','confirmar','error')) elegir(f.lugar); },
        cancelar(){ if (vale()) cerrar(); },
      };
      return f;
    }
    // Abre una fase: en el aparato si la toma, si no con `dialogo` (la vista de siempre). → el turno de la vista.
    function faseEntrada(f,fase,dialogo) {
      flujo=null; f.fase=fase; f.barra=null; f.dialogo=dialogo;   // (abrir su fase no termina la entrada)
      if (avisarEntrada(f)) {
        mesa?.salir(); pagina++;
        if (hoja.open) hoja.close();
        hoja.replaceChildren(); visibilidad();
      } else dialogo();
      flujo=f;
      return pagina;
    }
    function avanceEntrada(f,x,a) {
      if (flujo!==f||f.fase!=='leyendo') return;
      f.fraccion=x;
      if (a) f.avance={archivo:a.archivo,fraccion:a.fraccion};
      f.barra?.(x);
      avisarEntrada(f);
    }
    function confirmarEntrada(f,plan,fallida=false) {
      if (!f.plan) plan.cinta.pistas.forEach((p,i)=>{ if (p.duracion&&f.archivos[i]) f.archivos[i].duracion=p.duracion; });
      f.plan=plan; f.fallida=fallida;
      faseEntrada(f,'confirmar',()=>confirmar(plan,fallida));
    }
    function errorEntrada(f,e) {
      if (!esActual()||e?.name==='AbortError') return;
      f.mensaje=e?.name==='Error'?e.message:'NO SE PUDO LEER EL ESTANTE';
      faseEntrada(f,'error',()=>error(e));
    }
    // Fin de la entrada: su tarea se aborta y el aparato recibe fase null.
    function soltarEntrada() {
      const f=flujo;
      if (!f) return;
      flujo=null; f.tarea?.abort(); f.fase=null; f.barra=null;
      avisarEntrada(f);
    }
    function confirmar(plan, fallida=false) {
      const {cinta,anterior,motivo,bytes,libre}=plan;
      vista_(T().soporte+' '+dos(cinta.lugar));
      elemento('p',hoja,cinta.titulo+' · '+cinta.pistas.length+(cinta.pistas.length===1?' PISTA':' PISTAS'));
      elemento('p',hoja,'COPIA LOCAL DE '+mib(bytes)+'. HASTA '+flipSonoEstante.limite/1048576+' MIB POR PISTA. RESERVAMOS 100 MIB PARA EL CARRETE.'+
        (libre!==undefined?' DISPONIBLES ANTES DE COPIAR '+mib(libre)+'.':''));
      if (anterior) elemento('p',hoja,'SE REEMPLAZARÁ «'+anterior.titulo+'» SOLO SI TERMINA LA COPIA.');
      if (motivo||fallida) elemento('p',hoja,(fallida?'NO SE GUARDÓ LA COPIA':motivo)+'. '+T().intactas+'.');
      const fila=elemento('div',hoja,null,'sonoFila');
      if (!motivo&&!fallida) boton(fila,anterior?'REEMPLAZAR':'GUARDAR COPIA',()=>guardar(plan,false),'sonoGuardar');
      if (!anterior || anterior.temporal) {
        boton(fila,anterior?'REEMPLAZAR ESTA SESIÓN':'ESTA SESIÓN',()=>guardar(plan,true),'sonoTemporal');
        elemento('p',hoja,'ESTA SESIÓN SE PIERDE AL CERRAR O RECARGAR.');
      }
      boton(fila,'ELEGIR MENOS',()=>elegir(cinta.lugar));
    }
    async function guardar(plan, temporal) {
      const f=flujo?.plan===plan?flujo:null;
      if (f) flujo=null;   // (copiar es la fase siguiente de la misma entrada: abortar la tarea anterior no la termina)
      cancelar(); const t=tarea=new AbortController();
      const dialogo=()=>{
        vista_(temporal?'PREPARANDO':'COPIANDO');
        espera(temporal?'UN MOMENTO':'COPIANDO '+mib(plan.bytes)+' AL TELÉFONO. NO CIERRES');
      };
      let turno;
      if (f) { f.tarea=t; f.temporal=temporal; turno=faseEntrada(f,'copiando',dialogo); }
      else { dialogo(); turno=pagina; }
      try {
        const c=await flipSonoEstante.guardar(plan,{temporal,reemplazar:!!plan.anterior,signal:t.signal});
        if (!esActual()||turno!==pagina) return;
        if (origen(c)===aparato) slots[c.lugar-1]=c;
        preparar(c);
      } catch (e) {
        if (!esActual()||turno!==pagina) return;
        if (e?.message?.startsWith('EL ESTANTE')) f?errorEntrada(f,e):error(e);
        else f?confirmarEntrada(f,plan,true):confirmar(plan,true);
      }
    }
    on(input,'change',async()=>{
      const files=Array.from(input.files);
      input.value='';root.append(input);
      if (!files.length) return;
      cancelar();tarea=new AbortController();
      const f=nuevaEntrada(indiceElegido,files,tarea);
      const turno=faseEntrada(f,'leyendo',()=>{
        vista_('REVISANDO ARCHIVOS');
        f.barra=espera('LEYENDO '+(files.length>1?files.length+' ARCHIVOS':'EL ARCHIVO'));
      });
      try {
        const plan=await estante().preparar(f.lugar,files,f.tarea.signal,(x,a)=>avanceEntrada(f,x,a));
        if (esActual()&&turno===pagina) confirmarEntrada(f,plan);
      } catch(e) { if (turno===pagina) errorEntrada(f,e); }
    });
    // Escape (o Atrás) con la entrada en el dibujo del aparato: la cancela antes que las teclas propias del aparato
    // (este oyente se registra antes que los suyos), salvo lo que el aparato tenga abierto encima de ella
    // (maquina.encima?() → ¿cerró algo puesto sobre la entrada?: la elección de apariencia de la computadora).
    on(window,'keydown',e=>{
      if (e.key!=='Escape'||!flujo||hoja.open||gesto||$('shellLauncher').classList.contains('is-open')) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!maquina?.encima?.()) cerrar();
    },{capture:true});
    on(hoja,'cancel',e=>{e.preventDefault();cerrar()});
    on(document,'keydown',e=>{
      if (hoja.open||e.key!=='Escape') return;
      if ($('shellLauncher').classList.contains('is-open')) {
        // MODOS lo abrió el paso anterior: el siguiente sale a la cámara como cualquier módulo, sin volver aquí en ciclo.
        if (!porAtras) return;
        e.preventDefault(); e.stopImmediatePropagation();
        porAtras = false; flipShell.openLauncher(false); flipShell.goModule('cam');
        return;
      }
      e.preventDefault(); e.stopImmediatePropagation();
      if (gesto) soltar(null,true);
      else if (maquina?.atras?.()) {}
      else if (enMesa()) mesa.salir();
      else if (ampliado()) ampliar(false);
      else if (enMano()) preparar(null);
      else { porAtras = true; flipShell.openLauncher(true); }
    },{capture:true});
    const obs=new MutationObserver(visibilidad);
    obs.observe(document.body,{attributes:true,attributeFilter:['class','data-sono-atenuado']});
    obs.observe($('shellLauncher'),{attributes:true,attributeFilter:['class']});
    const size=new ResizeObserver(()=>maquina?.redimensionar());
    on(document,'visibilitychange',()=>{if(document.hidden)recordar();visibilidad()});
    on(window,'resize',()=>maquina?.redimensionar());
    on(window,'pagehide',()=>{salir()});
    pintarMaquina(aparato);
    visibilidad();mandos();enfocar(add);
    async function recuperar(){
      const turno=cambio;
      try {
        let m=memoria;
        if (!m) try {m=JSON.parse(localStorage.getItem(marca));} catch (_) {}
        const guardadas=await flipSonoEstante.de(m?.aparato || 'casetera').lista();
        if (!esActual() || turno!==cambio) return;
        if (!m?.aparato || m.aparato === aparato) slots=guardadas;
        const c=m && guardadas[m.lugar-1];
        if (c && m.rev===c.rev && !hoja.open) {
          item=c; paso=def ? def.puertas.length-1 : 99; detenido=true;
          audio.insertar(c,m.indice,m.tiempo);mandos();enfocar(maquina?.foco(paso));
        }
      } catch (_) { if (esActual()) aviso('NO SE PUDO ABRIR EL ESTANTE'); }
    }
    montar(aparato);
    recuperar();
    cargarMesa().then(iniciarMesa, () => {});
    function salir() {
      if (!esActual()) return;
      recordar();
      mesa?.destruir(); mesa = null;
      desmontar();
      vida.abort();cancelar();obs.disconnect();size.disconnect();
      clearTimeout(minuto);clearTimeout(ultimaAlerta);
      cancelFrame(cuadro);audio.expulsar();
      if (hoja.open) hoja.close();
      nav.remove();maquinaTecla.remove();mesaTecla.remove();root.remove();
      document.body.classList.remove('sono-ampliado');
      actual=null;
    }
    return { salir, cambiar, datos:()=>({cuadros:0,horneados:0,ready:false,...maquina?.datos(),aparato,puerta:puerta(),
      estado:estado.estado,indice:estado.indice,volumen:estado.volumen,apagado,duracion:audio.leer().duracion,
      tiempoAudio:audio.leer().tiempo,detenido,mesa:mesa?.datos()||null,entrada:flujo?.fase||null}) };
  }
  window.flipSonoAparatos = {
    entrar(){ if (!actual) actual=crear(); },
    salir(){ actual?.salir(); },
    datos(){ return actual?.datos(); },
    cambiar(id){ return actual?.cambiar(id); },
    aparatos: Object.keys(APARATOS),
    // Contrato de un aparato (lo llama su archivo al cargarse):
    //   id, nombre, lienzo (id del <canvas>), textos {estante, soporte, este, leyendo, reproducir, intactas},
    //   puertas [vacío, …pasos del ritual, dentro] (valores de data-puerta), puerta (tecla que abre el estante
    //   y deja la vista ampliada), teclas {id: etiqueta} (piezas HTML; 'volume' es deslizador común),
    //   crear(canvas, mando) → {redimensionar, pintar(s) → ¿otro cuadro?, suspender(sí), destruir, datos,
    //   mandos(vista) → {leyenda}, foco(paso) → tecla, pulsar(id, e), gesto?(fase, g, e, dx, dy) → ¿consumido?,
    //   teclado?(id, e), atras?() → ¿cerró algo propio con Escape o Atrás?, estante?(slots) (el estante dentro de
    //   su dibujo), entrada?(e) → ¿enseña esta fase de la entrada de archivos? (contrato junto a avisarEntrada),
    //   encima?() → ¿cerró lo que tenía abierto sobre su entrada? (Escape antes de cancelarla)}.
    registrar(def){ registro[def.id] = def; },
  };
  addEventListener('pageshow',e=>{
    if (e.persisted && document.body.hasAttribute('data-sono-casete')) flipSonoAparatos.entrar();
  });
})();
