// SONO local. Ningún permiso de captura, recurso o manejador fuera de la vista del aparato.
(() => {
  'use strict';
  const marca = 'flip.sono.cinta';
  let actual, memoria;
  const colores = ['#ba351b','#25745d','#2f568e','#cc9020','#784475','#343437'];
  const mib = n => (Math.ceil(n / 104857.6) / 10).toFixed(1) + ' MIB';
  const dos = n => String(n).padStart(2, '0');
  function reloj(segs) {
    const n = Math.max(0, Math.floor(segs));
    return dos(Math.floor(n / 60) % 100) + ':' + dos(n % 60);
  }
  function crear() {
    const vida = new AbortController(), estante = window.flipSonoEstante;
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
    root.setAttribute('aria-label', 'CASETERA');
    const canvas = elemento('canvas', root);
    canvas.id = 'sonoCasete';
    canvas.setAttribute('aria-hidden','true');
    const nav = elemento('nav', $('shellTop'));
    nav.id = 'sonoNav';
    nav.setAttribute('aria-label','MÚSICA');
    const enMano = () => puerta === 'mano' || puerta === 'apoyada';
    const shelf = boton(nav, 'CINTAS', () => enMano() ? insertar() : abrir(), 'sonoCintas');
    boton(nav, 'ONDAS', () => flipShell.goModule('sono', false), 'sonoOndas');
    boton(nav, 'ESCENAS', () => flipShell.goModule('wmp'), 'sonoEscenas');
    const full = boton(nav, '', () => ampliar(true), 'sonoAmpliar');
    full.setAttribute('aria-label','AMPLIAR CASETERA');
    full.innerHTML = flipShell.icon('full');
    const input = elemento('input', root);
    input.type = 'file'; input.multiple = true; input.accept = 'audio/*'; input.hidden = true; input.id = 'sonoArchivosInput';
    const keys = {};
    for (const [id,label] of Object.entries({door:'METER CINTA',counter:'TIEMPO RESTANTE',volume:'VOLUMEN',
      eject:'EXPULSAR',rew:'REBOBINAR',play:'REPRODUCIR',ff:'AVANZAR',pause:'PAUSA',stop:'ALTO'})) {
      const b = keys[id] = boton(root,'', () => pulsar(id));
      b.className = 'sonoPieza';
      b.dataset.tecla = id;
      b.setAttribute('aria-label',label);
      b.title = label;
    }
    const vol = keys.volume;
    vol.setAttribute('role','slider');
    vol.setAttribute('aria-valuemin','0'); vol.setAttribute('aria-valuemax','100');
    const add = boton(root, '+ ARCHIVOS', () => elegir(), 'sonoArchivos');
    const mensaje = elemento('output', root);
    mensaje.id = 'sonoAviso'; mensaje.setAttribute('aria-live','polite');
    const hoja = elemento('dialog', root);
    hoja.id = 'sonoEstante'; hoja.setAttribute('aria-label','CINTAS');
    const esActual = () => !vida.signal.aborted;
    let item = null, puerta = 'abierta', estado, slots = Array(6).fill(null), resto = false;
    let presion = '', avance = null, movimiento, gesto, indiceElegido, tarea, pagina = 0, cambio = 0;
    let minuto, apagado = false, detenido = false, ultimaAlerta, porAtras = false;
    const audio = flipSonoAudio.crear(cambioAudio);
    estado = audio.leer();
    const dibujo = flipSonoCasete.crear(canvas, colocar, pedir);
    function colocar(areas, p) {
      delete root.dataset.listo;
      for (const [id, b] of Object.entries(keys)) {
        const {x,y,w,h} = areas[id];
        b.style.left = (p.left+(x+w/2)*p.k)+'px';
        b.style.top = (p.top+(y+h/2)*p.k)+'px';
        b.style.width = Math.max(44,w*p.k)+'px';
        b.style.height = Math.max(44,h*p.k)+'px';
      }
      add.style.left = keys.door.style.left;
      add.style.top = keys.door.style.top;
    }
    function ampliar(si) {
      document.body.classList.toggle('sono-ampliado',si);
      mandos(); enfocar(si ? (item ? keys.door : add) : full);
      dibujo.redimensionar();
    }
    function aviso(texto) {
      clearTimeout(ultimaAlerta);
      mensaje.textContent = texto;
      if (texto) ultimaAlerta = setTimeout(() => { mensaje.textContent=''; }, 3600);
    }
    function mandos() {
      root.dataset.puerta = puerta;
      root.dataset.transporte = estado.estado;
      add.hidden = !!item;
      keys.door.disabled = !item;
      const leyenda = puerta === 'mano' ? 'METER CINTA' : puerta === 'apoyada' ? 'CERRAR TAPA' :
        document.body.classList.contains('sono-ampliado') ? 'VOLVER A LA BARRA' : 'ABRIR CINTAS';
      keys.door.setAttribute('aria-label',leyenda); keys.door.title = leyenda;
      for (const k of ['rew','ff','play','pause','stop']) keys[k].disabled = puerta !== 'cerrada';
      keys.counter.setAttribute('aria-pressed',String(resto));
      vol.setAttribute('aria-valuenow',Math.round(estado.volumen*100));
      keys.play.setAttribute('aria-pressed',String(['marcha','espera'].includes(estado.estado)));
      keys.pause.setAttribute('aria-pressed',String(estado.estado === 'pausa'));
      // El mismo gesto que admite el cristal queda escrito en la barra, sin tapar el mecanismo.
      shelf.textContent = enMano() ? leyenda : item?.temporal ? 'CINTAS · T' : item ? 'CINTAS '+dos(item.lugar) : 'CINTAS';
      shelf.setAttribute('aria-label',enMano() ? leyenda : item ?
        'CINTAS · '+item.titulo+' · '+(estado.indice+1)+' DE '+item.pistas.length : 'CINTAS');
    }
    function cambioAudio(s) {
      if (!esActual()) return;
      estado = s;
      if (s.aviso) aviso(s.aviso);
      if (s.estado === 'marcha') detenido = false;
      mandos(); pedir();
    }
    function pedir() {
      if (!apagado && esActual()) scheduleFrame(cuadro);
    }
    function cuadro(now) {
      if (apagado || !esActual() || document.hidden) return;
      const s = audio.leer(), tiempo = avance ?? s.tiempo;
      const noche = puerta === 'cerrada' && (detenido || s.estado === 'fin');
      const date = noche ? new Date() : null;
      const display = noche ? dos(date.getHours())+':'+dos(date.getMinutes()) : reloj(resto ? s.duracion-tiempo : tiempo);
      dibujo.pintar({...s, tiempo, item, puerta, noche, display, presion, beat: audio.rms(now)});
      if (!root.dataset.listo && dibujo.datos().ready) root.dataset.listo = 'si';
      if (s.estado === 'marcha') pedir();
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
      dibujo.suspender(apagado);
      if (!apagado) pedir();
    }
    function recordar() {
      const s = audio.leer();
      memoria = item && puerta === 'cerrada' ? { lugar:item.lugar, rev:item.rev, indice:s.indice, tiempo:s.tiempo } : null;
      try {
        if (memoria && !item.temporal) localStorage.setItem(marca, JSON.stringify(memoria));
        else localStorage.removeItem(marca);
      } catch (_) {}
    }
    function preparar(c) {
      if (document.body.classList.contains('sono-ampliado')) ampliar(false);
      cambio++; item = c; puerta = c ? 'mano' : 'abierta';
      detenido = resto = false;
      audio.expulsar();
      recordar(); mandos(); cerrar(); pedir();
      enfocar(c ? keys.door : add);
    }
    function insertar() {
      if (puerta === 'mano') { puerta = 'apoyada'; enfocar(keys.door); }
      else if (puerta === 'apoyada') {
        puerta = 'cerrada';
        audio.insertar(item); recordar(); enfocar(keys.play);
      } else if (puerta === 'cerrada') {
        if (document.body.classList.contains('sono-ampliado')) ampliar(false);
        else abrir();
      }
      mandos(); pedir();
    }
    function pulsar(id) {
      if (id === 'door') insertar();
      else if (id === 'eject') { preparar(null); abrir(); }
      else if (id === 'counter') { resto=!resto; detenido=false; mandos(); pedir(); }
      else if (id === 'play') {
        if (estado.estado === 'error') editar(item);
        else if (estado.estado === 'cargando') aviso('LEYENDO LA CINTA');
        else if (estado.estado === 'fin' && estado.indice) { audio.alto(); aviso('PULSA REPRODUCIR PARA VOLVER AL INICIO'); }
        else audio.reproducir();
      } else if (id === 'pause') {
        if (estado.estado === 'pausa') audio.reproducir();
        else audio.pausa();
      } else if (id === 'stop') { detenido=true; audio.alto(); }
      else if (id === 'rew'||id === 'ff') {
        detenido=false; audio.buscar(audio.leer().tiempo + (id === 'ff' ? 10 : -10));
      }
    }
    // El arrastre y la pulsación larga sólo preseleccionan. El medio salta al soltar.
    function mover(e) {
      if (!gesto || e.pointerId !== gesto.id) return;
      const dx=e.clientX-gesto.x, dy=e.clientY-gesto.y;
      if (gesto.tecla==='volume') audio.volumenA(gesto.valor + (dx-dy)/150);
      if (gesto.tecla==='door' && puerta==='mano') {
        movimiento = dy > 14;
        keys.door.classList.toggle('sonoDestino',movimiento);
      }
    }
    function mantener() {
      if (!gesto) return;
      const dir=gesto.tecla==='ff'?1:-1;
      avance = Math.min(estado.duracion,Math.max(0,gesto.valor+dir*(performance.now()-gesto.t0)*.032));
      pedir(); gesto.timer=setTimeout(mantener,70);
    }
    function soltar(e,cancelado) {
      if (!gesto || e && e.pointerId!==gesto.id) return;
      const b=keys[gesto.tecla];
      clearTimeout(gesto.timer);
      if (!cancelado && (avance!==null || movimiento)) {
        if (avance!==null) audio.buscar(avance); else insertar();
        b.dataset.omitir='si';
      }
      if (cancelado) {
        b.dataset.omitir='si';
        if (gesto.tecla==='volume') audio.volumenA(gesto.valor);
      }
      keys.door.classList.remove('sonoDestino');
      avance=null; presion=''; gesto=null; movimiento=false; pedir();
    }
    for (const [tecla,b] of Object.entries(keys)) {
      on(b,'pointerdown',e=>{
        if (gesto || e.button!==0) return;
        delete b.dataset.omitir;
        b.setPointerCapture(e.pointerId);
        gesto={tecla,id:e.pointerId,x:e.clientX,y:e.clientY,t0:performance.now(),
          valor:tecla==='volume'?estado.volumen:audio.leer().tiempo};
        if (['ff','rew'].includes(tecla)) gesto.timer=setTimeout(mantener,350);
        presion=tecla; pedir();
      });
      on(b,'pointermove',mover);
      on(b,'pointerup',e=>soltar(e,false));
      on(b,'pointercancel',e=>soltar(e,true));
      on(b,'lostpointercapture',e=>soltar(e,true));
      on(b,'click',e=>{
        if (b.dataset.omitir && e.detail) { delete b.dataset.omitir; e.stopImmediatePropagation(); }
      },{capture:true});
    }
    on(vol,'keydown',e=>{
      const v=estado.volumen;
      const n={ArrowUp:v+.05,ArrowRight:v+.05,ArrowDown:v-.05,ArrowLeft:v-.05,Home:0,End:1}[e.key];
      if (n!==undefined) { e.preventDefault();audio.volumenA(n); }
    });
    function cancelar() {
      tarea?.abort(); tarea=null; pagina++;
    }
    function cerrar() {
      cancelar();
      if (hoja.open) hoja.close();
      hoja.replaceChildren();
      visibilidad();
    }
    function vista(titulo) {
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
      vista('CINTAS');
      elemento('p',hoja,e?.name==='Error'?e.message:'NO SE PUDO LEER EL ESTANTE');
      boton(hoja,'VER CINTAS',abrir);
    }
    async function abrir() {
      cancelar();
      const turno=vista('CINTAS');
      try {
        const disponibles=await estante.lista();
        if (!esActual()||pagina!==turno) return;
        slots=disponibles;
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
            if (item?.lugar===c.lugar) {
              b.onclick=()=>{cerrar();enfocar(keys.door)};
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
      vista('CINTA '+dos(c.lugar));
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
      const enUso=item?.lugar===c.lugar;
      if (enUso) {
        elemento('span',pie,'EXPULSA PARA EDITAR');
        boton(pie,'EXPULSAR',()=>{ preparar(null); editar(c); });
        for (const b of [...campos.children,...lista.querySelectorAll('button')]) b.disabled=true;
        return;
      }
      boton(pie,'GUARDAR',()=>modificar(signal=>estante.editar(c,nombre.value,+tinta.value,orden,signal)));
      boton(pie,'REELEGIR',()=>elegir(c.lugar));
      boton(pie,'QUITAR',()=>{
        vista('QUITAR CINTA '+dos(c.lugar));
        elemento('p',hoja,'SE QUITA LA COPIA DE ESTA CINTA. TUS ARCHIVOS ORIGINALES SE CONSERVAN.');
        boton(hoja,'CONFIRMAR',()=>modificar(signal=>estante.quitar(c,signal)));
      });
    }
    async function modificar(fn) {
      cancelar(); tarea=new AbortController();
      const turno=vista('GUARDANDO');
      try { await fn(tarea.signal); if (esActual() && turno===pagina) abrir(); }
      catch(e) { if (turno===pagina) error(e); }
    }
    function confirmar(plan, fallida=false) {
      const {cinta,anterior,motivo,bytes,libre}=plan;
      vista('CINTA '+dos(cinta.lugar));
      elemento('p',hoja,cinta.titulo+' · '+cinta.pistas.length+(cinta.pistas.length===1?' PISTA':' PISTAS'));
      elemento('p',hoja,'COPIA LOCAL DE '+mib(bytes)+'. HASTA 50 MIB POR PISTA. RESERVAMOS 100 MIB PARA EL CARRETE.'+
        (libre!==undefined?' DISPONIBLES ANTES DE COPIAR '+mib(libre)+'.':''));
      if (anterior) elemento('p',hoja,'SE REEMPLAZARÁ «'+anterior.titulo+'» SOLO SI TERMINA LA COPIA.');
      if (motivo||fallida) elemento('p',hoja,(fallida?'NO SE GUARDÓ LA COPIA':motivo)+'. TUS CINTAS SIGUEN INTACTAS.');
      const fila=elemento('div',hoja,null,'sonoFila');
      if (!motivo&&!fallida) boton(fila,anterior?'REEMPLAZAR':'GUARDAR COPIA',()=>guardar(plan,false),'sonoGuardar');
      if (!anterior || anterior.temporal) {
        boton(fila,anterior?'REEMPLAZAR ESTA SESIÓN':'ESTA SESIÓN',()=>guardar(plan,true),'sonoTemporal');
        elemento('p',hoja,'ESTA SESIÓN SE PIERDE AL CERRAR O RECARGAR.');
      }
      boton(fila,'ELEGIR MENOS',()=>elegir(cinta.lugar));
    }
    async function guardar(plan, temporal) {
      cancelar(); tarea=new AbortController();
      const turno=vista(temporal?'PREPARANDO':'COPIANDO');
      try {
        const c=await estante.guardar(plan,{temporal,reemplazar:!!plan.anterior,signal:tarea.signal});
        if (!esActual()||turno!==pagina) return;
        slots[c.lugar-1]=c;
        preparar(c);
      } catch (e) {
        if (!esActual()||turno!==pagina) return;
        if (e?.message?.startsWith('EL ESTANTE')) error(e);
        else confirmar(plan,true);
      }
    }
    on(input,'change',async()=>{
      const files=Array.from(input.files);
      input.value='';root.append(input);
      if (!files.length) return;
      cancelar();tarea=new AbortController();
      const turno=vista('REVISANDO ARCHIVOS');
      try {
        const plan=await estante.preparar(indiceElegido,files,tarea.signal);
        if (esActual()&&turno===pagina) confirmar(plan);
      } catch(e) { if (turno===pagina) error(e); }
    });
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
      else if (document.body.classList.contains('sono-ampliado')) ampliar(false);
      else if (puerta==='mano'||puerta==='apoyada') preparar(null);
      else { porAtras = true; flipShell.openLauncher(true); }
    },{capture:true});
    on(canvas,'click',()=>{if(document.body.classList.contains('sono-ampliado'))ampliar(false)});
    const obs=new MutationObserver(visibilidad);
    obs.observe(document.body,{attributes:true,attributeFilter:['class','data-sono-atenuado']});
    obs.observe($('shellLauncher'),{attributes:true,attributeFilter:['class']});
    const size=new ResizeObserver(()=>dibujo.redimensionar());
    size.observe(canvas);
    on(document,'visibilitychange',()=>{if(document.hidden)recordar();visibilidad()});
    on(window,'resize',dibujo.redimensionar);
    on(window,'pagehide',()=>{salir()});
    visibilidad();mandos();enfocar(add);
    async function recuperar(){
      const turno=cambio;
      try {
        const guardadas=await estante.lista();
        if (!esActual() || turno!==cambio) return;
        slots=guardadas;
        let m=memoria;
        if (!m) try {m=JSON.parse(localStorage.getItem(marca));} catch (_) {}
        const c=m && slots[m.lugar-1];
        if (c && m.rev===c.rev && !hoja.open) {
          item=c; puerta='cerrada'; detenido=true;
          audio.insertar(c,m.indice,m.tiempo);mandos();enfocar(keys.play);
        }
      } catch (_) { if (esActual()) aviso('NO SE PUDO ABRIR EL ESTANTE'); }
    }
    recuperar();
    function salir() {
      if (!esActual()) return;
      recordar();vida.abort();cancelar();obs.disconnect();size.disconnect();
      clearTimeout(minuto);clearTimeout(gesto?.timer);clearTimeout(ultimaAlerta);
      cancelFrame(cuadro);audio.expulsar();dibujo.destruir();
      if (hoja.open) hoja.close();
      nav.remove();root.remove();
      document.body.classList.remove('sono-ampliado');
      actual=null;
    }
    return { salir, datos:()=>({...dibujo.datos(),puerta,estado:estado.estado,indice:estado.indice,
      volumen:estado.volumen,apagado,duracion:audio.leer().duracion}) };
  }
  window.flipSonoAparatos = {
    entrar(){ if (!actual) actual=crear(); },
    salir(){ actual?.salir(); },
    datos(){ return actual?.datos(); }
  };
  addEventListener('pageshow',e=>{
    if (e.persisted && document.body.hasAttribute('data-sono-casete')) flipSonoAparatos.entrar();
  });
})();
