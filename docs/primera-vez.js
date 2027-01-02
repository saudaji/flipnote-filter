(() => {
  'use strict';
  if (!window.flipShell || !window.flipPiel || !window.flipInventario) return;
  const CORREO_OPINION = '';
  const $ = id => document.getElementById(id);
  const el = (tag,text,clase) => {
    const n=document.createElement(tag);
    if(text) n.textContent=text;
    if(clase) n.className=clase;
    return n;
  };
  const leer = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const guardar = (k,v) => { try { localStorage.setItem(k,v); } catch (_) {} };
  const boton = (texto,fn) => { const n=el('button',texto); n.type='button'; n.addEventListener('click',fn); return n; };
  const hoja = (id,titulo) => {
    const n=el('dialog',null,'guia-hoja hoja-piel'); n.id=id;
    const header=el('header'), h=el('h2',titulo);
    h.id=id+'Titulo'; n.setAttribute('aria-labelledby',h.id);
    header.append(h,boton('Cerrar',()=>n.close())); n.append(header); document.body.append(n); return n;
  };
  const catalogo=flipInventario, tele=window.flipTelemetria;
  const guia=hoja('guiaPanel','Guía'), primera=hoja('primeraPanel','Plantillas');
  const detalle=hoja('guiaDetalle','');
  const buscar=el('input'); buscar.type='search'; buscar.placeholder='Buscar en la guía'; buscar.setAttribute('aria-label',buscar.placeholder);
  const lista=el('div',null,'guia-lista'), opciones=el('div',null,'guia-tarjetas');
  guia.append(buscar,lista); primera.append(opciones);

  let probadas=new Set();
  try { probadas=new Set(JSON.parse(leer('flip.guia.probadas') || '[]')); } catch (_) {}
  let posicion=0, pendiente=!!window.flipPrimeraSesion, sesionInicial=false, volverAPortada=false;
  let oferta, preguntar=false;
  const vistas=new WeakSet();
  const ios=()=>/iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints>1);
  const instalada=()=>matchMedia('(display-mode: standalone)').matches || navigator.standalone===true;
  addEventListener('beforeinstallprompt',e=>{e.preventDefault(); oferta=e;});
  addEventListener('appinstalled',()=>{oferta=null; instalar.hidden=true;});
  function info(titulo,frase){
    detalle.querySelector('h2').textContent=titulo;
    detalle.querySelector('p')?.remove(); detalle.append(el('p',frase)); detalle.showModal();
  }
  function instalarApp(){
    if(instalada()) return info('Instalar','FLIP ya está en tu pantalla de inicio.');
    if(oferta){ const e=oferta; oferta=null; e.prompt(); return; }
    info('Instalar',ios()?'Abre Compartir, elige Agregar a inicio y toca Agregar.':'Abre el menú del navegador y busca Instalar app o Agregar a la pantalla principal.');
  }
  const instalar=boton('Instalar FLIP',()=>{instalar.hidden=true; instalarApp();});
  instalar.id='guiaInstalar'; instalar.hidden=true;
  const permiso=el('section',null,'guia-pregunta hoja-piel'); permiso.id='guiaConsentimiento'; permiso.hidden=true;
  permiso.append(el('h2','¿Compartes el uso y los errores de FLIP?'),
    el('p','Incluye los pasos de esta primera foto. Puedes cambiarlo en Privacidad.'));
  const datos=boton('Ver los datos',()=>{$('teleAbrir').click();$('teleDatos').open=true;});
  const respuestas=el('div');
  for(const [etiqueta,acepta] of [['Sí, compartir',true],['No, gracias',false]]){
    respuestas.append(boton(etiqueta,()=>{if(acepta) tele.enciende(); else tele.apaga(); permiso.hidden=true;}));
  }
  permiso.append(datos,respuestas);
  $('shellViewer').append(permiso,instalar);
  function vista(blob){
    if(!blob || vistas.has(blob) || (!sesionInicial && !leer('flip.guia.primeraFoto')))return;
    vistas.add(blob);guardar('flip.guia.primeraFoto','1');
    document.body.classList.add('guia-descubre');
    if(sesionInicial && tele?.estado().configurada && !leer('flip.guia.pregunta') && !leer('flip.telemetria')){
      guardar('flip.guia.pregunta','1'); permiso.hidden=false; preguntar=true; return;
    }
    if(!instalada() && (oferta || ios()) && !leer('flip.guia.instalar')){
      guardar('flip.guia.instalar','1'); instalar.hidden=false;
    }
  }
  function cerrarCarrete(){
    if(volverAPortada){volverAPortada=false;$('splash').classList.remove('hidden');}
    permiso.hidden=true; instalar.hidden=true;
    if(preguntar){preguntar=false; tele?.descartaInicio();}
    if(sesionInicial)estudio?.alCerrarFoto();
  }
  const nav=el('div',null,'guia-enlaces');
  const entrada=boton('Guía',abrirGuia); entrada.className='guia-entrada';
  const desdeMenu=boton('Plantillas',mostrarPlantillas);
  nav.append(entrada,desdeMenu); $('shellLauncher').querySelector('.launcher-head h2').after(nav);
  const consultas=el('div',null,'guia-acciones');
  consultas.append(boton('Ver el recorrido', repetirRecorrido),$('teleAbrir'));
  guia.insertBefore(consultas,buscar);
  if(CORREO_OPINION){
    const bloque=el('div',null,'guia-opinion'), mensaje=el('a','Cuéntanos'), previo=el('small');
    const version=tele?.preparaReporte('opinión').version;
    const campo=el('input');campo.maxLength=64;campo.placeholder='Modelo del celular';campo.setAttribute('aria-label','Modelo del celular');
    campo.addEventListener('input',()=>modelo(campo.value.trim()));
    function modelo(valor){
      const cuerpo='Versión: '+(version || 'sin identificar')+'\nModelo: '+(valor || 'sin identificar');
      previo.textContent=cuerpo; mensaje.href='mailto:'+encodeURIComponent(CORREO_OPINION)+'?subject=FLIP&body='+encodeURIComponent(cuerpo);
    }
    modelo('');
    $('shellModule').addEventListener('click',()=>navigator.userAgentData?.getHighEntropyValues(['model']).then(d=>{if(d.model && !campo.value){campo.value=d.model;modelo(d.model);}}).catch(()=>{}),{once:true});
    bloque.append(mensaje,previo,campo);nav.append(bloque);
  }
  // Si aparece un modo o una cámara sin edición editorial, también cuenta como novedad.
  const oficiales=()=>catalogo.fichas().filter(f=>!f.id.startsWith('CLON:'));
  let conocidos=null,recientes=new Set();
  try{const ids=JSON.parse(leer('flip.guia.catalogo'));if(Array.isArray(ids))conocidos=new Set(ids);}catch(_){}
  const nuevos=()=>oficiales().filter(f=>(conocidos && !conocidos.has(f.id)) || f.nueva>Number(leer('flip.guia.edicion')));
  function puntos(){
    entrada.classList.toggle('guia-nueva',nuevos().length>0);
  }
  puntos();
  const normal=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  function tarjeta(f,plantilla){
    const ficha=el('article',null,'guia-ficha');
    const img=el('img');img.alt='';img.loading=plantilla?'eager':'lazy';img.src=f.imagen;
    const texto=plantilla?f.nombre:probadas.has(f.id)?'✓ Probar de nuevo':'Probar';
    const tecla=boton(texto,event=>{event.stopPropagation();probar(f);});
    tecla.dataset[plantilla?'plantilla':'probar']=f.id;
    ficha.append(img);
    if(!plantilla){
      tecla.setAttribute('aria-label',texto+' · '+f.nombre);
      ficha.append(el('strong',f.nombre),el('span',f.frase),el('small',f.ruta));
      if(f.destino.control==='filmIso' || f.destino.control==='filmVelocidad') ficha.append(el('small',f.destino.control==='filmIso'?'Solo con sensor manual compatible en Android.':'Los tiempos rápidos requieren control manual en Android.'));
    }
    ficha.append(tecla);return ficha;
  }
  let grupoActual;
  const completos = new Set();
  function dibujar(){
    const grupos = new Map(), consulta = normal(buscar.value.trim());
    for(const f of catalogo.fichas()){
      if(consulta && !normal([f.nombre,f.frase,f.ruta,f.grupo].join(' ')).includes(consulta))continue;
      const nombre = recientes.has(f.id) ? 'Lo nuevo' : f.grupo;
      if(!grupos.has(nombre))grupos.set(nombre,[]);
      grupos.get(nombre).push(f);
    }
    const nombres = [...grupos.keys()].filter(n=>n!=='Lo nuevo');
    if(grupos.has('Lo nuevo'))nombres.unshift('Lo nuevo');
    lista.replaceChildren();
    if(!nombres.length){lista.append(el('p','Sin coincidencias.'));return;}
    if(!consulta && !grupos.has(grupoActual))grupoActual=grupos.has('Lo nuevo')?'Lo nuevo':null;

    function seccionGrupo(nombre){
      const seccion=el('section'), titulo=el('h3',nombre), grid=el('div',null,'guia-tarjetas');
      const fichas=grupos.get(nombre);
      const plegable=!consulta && fichas.length>4;
      const visibles=plegable && !completos.has(nombre) ? fichas.slice(0,4) : fichas;
      grid.append(...visibles.map(f=>tarjeta(f,false)));
      seccion.append(titulo,grid);
      if(plegable){
        const mas=boton('',()=>{
          if(completos.has(nombre))completos.delete(nombre);else completos.add(nombre);
          const nueva=seccionGrupo(nombre);
          seccion.replaceWith(nueva);
          if(completos.has(nombre))nueva.querySelectorAll('[data-probar]')[4].focus();
          else nueva.lastElementChild.focus();
        });
        mas.textContent=completos.has(nombre)?'Ver menos':'Ver todas ('+fichas.length+')';
        mas.setAttribute('aria-expanded',String(completos.has(nombre)));seccion.append(mas);
      }
      return seccion;
    }
    if(consulta){lista.append(...nombres.map(seccionGrupo));return;}
    const indice=el('nav',null,'guia-indice');
    indice.setAttribute('aria-label','Grupos de la guía');
    for(const nombre of nombres){
      const tecla=boton(nombre,()=>{
        grupoActual=nombre;
        for(const t of indice.children)t.setAttribute('aria-pressed',String(t===tecla));
        const nueva=seccionGrupo(nombre);
        lista.querySelector('section')?.remove();lista.append(nueva);
        const titulo=nueva.firstElementChild;
        titulo.tabIndex=-1;titulo.focus({preventScroll:true});titulo.scrollIntoView({block:'nearest'});
      });
      tecla.setAttribute('aria-pressed',String(grupoActual===nombre));indice.append(tecla);
    }
    lista.append(indice);
    if(grupoActual)lista.append(seccionGrupo(grupoActual));
  }
  lista.onscroll=()=>{if(guia.open)posicion=lista.scrollTop;};
  buscar.oninput=()=>{dibujar();lista.scrollTop=0;};
  function abrirGuia(){
    flipShell.openLauncher(false);
    const altas=nuevos();if(altas.length)recientes=new Set(altas.map(f=>f.id));
    dibujar();guia.showModal();lista.scrollTop=posicion;
    conocidos=new Set(oficiales().map(f=>f.id));guardar('flip.guia.catalogo',JSON.stringify([...conocidos]));
    guardar('flip.guia.edicion',String(catalogo.edicion));puntos();
  }
  function mostrarPlantillas(){
    flipShell.openLauncher(false);
    const fichas=catalogo.fichas();opciones.replaceChildren(...catalogo.plantillas.map(id=>tarjeta(fichas.find(f=>f.id===id),true)));
    primera.showModal();
  }
  const paradas=[
    'Toma fotos o graba video con el disparador. Encuentra tus tomas en el carrete.',
    'Elige una cámara y prueba más de 50 looks en vivo.',
    'Clona fotos tuyas o de Pinterest. Escanea texturas. Comparte filtros por enlace o QR.',
    'Abre Modos para hacer música, entrar a STAGE o diseñar en ESTUDIO.',
    'Por si te pierdes, aquí está la Guía. También puedes repetir el recorrido.'
  ];
  const nota=el('section',null,'hoja-piel');
  nota.id='recorrido'; nota.hidden=true; nota.setAttribute('aria-label','Recorrido');
  const cuenta=el('strong'), frase=el('p'), acciones=el('div');
  frase.id='recorridoFrase'; frase.setAttribute('aria-live','polite');
  // Al cerrar la última parada desde la nota se vuelve a la cámara (tocar Guía, en cambio, la abre sobre Modos).
  const aCamara=()=>{if(paso===paradas.length-1)flipShell.openLauncher(false);};
  const siguiente=boton('Siguiente',()=>{aCamara();avanzar();}), saltar=boton('Saltar',()=>{aCamara();terminar(true);});
  const probarClon=boton('Probar ahora',()=>{
    terminar(false);
    flipShell.pickCam('CLON',CAM_FAMILIES.CLON.variants[0].id);
  });
  acciones.append(probarClon,siguiente,saltar); nota.append(cuenta,frase,acciones);
  let paso=-1, mando=null;
  const lanzador=$('shellLauncher'), banda=$('cameraContext'), tira=$('navStrip');
  // (v181: las paradas 2 y 3 señalan la bandeja de Cámaras de siempre, no una hoja aparte)
  const enCamaras=()=>paso===1 || paso===2;
  function abrirCamaras(){
    for(let i=0;i<2 && banda.dataset.vista!=='camaras';i++)$('navCameraToggle').click();
    // (en tira, para que la nota y la ficha señalada quepan juntas)
    const todas=document.querySelector('#cameraChoose [data-nav-all]');
    if(todas.getAttribute('aria-expanded')==='true')todas.click();
  }
  function selectorClon(){return tira.querySelector('[data-strip-family="CLON"]');}
  function ubicar(){
    if(!mando || nota.hidden)return;
    const r=mando.getBoundingClientRect(), h=nota.offsetHeight, margen=8;
    const ref=enCamaras() ? tira.getBoundingClientRect() : r;
    const arriba=ref.top-h-margen;
    nota.style.top=Math.max(margen,Math.min(innerHeight-h-margen,arriba>=margen?arriba:ref.bottom+margen))+'px';
    nota.style.left=Math.max(margen,Math.min(innerWidth-nota.offsetWidth-margen,(r.left+r.right-nota.offsetWidth)/2))+'px';
  }
  function desmarcar(){
    if(!mando)return;
    mando.classList.remove('recorrido-mando');
    mando.removeAttribute('aria-describedby');
    mando=null;
  }
  function cerrarCajon(){
    if(banda.dataset.vista==='camaras')$('navCameraToggle').click();
  }
  function terminar(saltado){
    if(paso<0)return;
    tele?.evento('recorrido',{parada:paso+1,saltado});
    const devolverFoco=nota.contains(document.activeElement) && !enCamaras() ? mando : null;
    paso=-1; desmarcar(); nota.hidden=true; nota.remove(); cerrarCajon(); flipShell.todasALaVista?.();
    devolverFoco?.focus({preventScroll:true});
    guardar('flip.primera.vista','1');
    try{localStorage.removeItem('flip.primera.pendiente');}catch(_){}
  }
  function avanzar(){
    if(paso===paradas.length-1){terminar(false);return;}
    tele?.evento('recorrido',{parada:paso+1,saltado:false});
    mostrarParada(paso+1);
  }
  function muestraDeCamara(){
    const tiles=[...document.querySelectorAll('.nav-strip-tile')];
    const caja=document.querySelector('.nav-strip-items').getBoundingClientRect();
    return tiles.find(t=>{
      const r=t.getBoundingClientRect();
      return r.width && r.left>=caja.left-1 && r.right<=caja.right+1 && t.getAttribute('aria-pressed')!=='true';
    }) || tiles.find(t=>t.getAttribute('aria-pressed')==='true');
  }
  function mostrarParada(indice){
    desmarcar(); paso=indice;
    if(enCamaras())abrirCamaras(); else cerrarCajon();
    if(indice===2){
      document.querySelector('#cameraFamily [data-group="custom"]:not(#navCameraToggle)')?.click();
    }
    if(indice===4)flipShell.openLauncher(true);
    const mandos=[()=>$('deckShutter'),muestraDeCamara,selectorClon,()=>$('shellModule'),()=>entrada];
    mando=mandos[indice]();
    const host=indice===4?lanzador:document.body;
    host.append(nota); nota.hidden=false; nota.dataset.paso=String(indice+1);
    cuenta.textContent=(indice+1)+' / '+paradas.length+(indice===2?' · CLON y ESCÁNER':'');
    frase.textContent=paradas[indice]; probarClon.hidden=indice!==2;
    mando.classList.add('recorrido-mando'); mando.setAttribute('aria-describedby',frase.id);
    ubicar(); siguiente.focus({preventScroll:true}); requestAnimationFrame(ubicar);
  }
  document.addEventListener('click',e=>{
    if(!mando || !mando.contains(e.target))return;
    // El control conserva su manejador: dispara, elige un look o abre su hoja.
    avanzar();
  });
  // (volver con ‹ también pasa a la parada siguiente)
  new MutationObserver(()=>{if(enCamaras() && banda.dataset.vista==='reposo')avanzar();}).observe(banda,{attributes:true,attributeFilter:['data-vista']});
  const geometria=new ResizeObserver(ubicar);
  for(const nodo of [nota,$('camDeck'),lanzador])geometria.observe(nodo);
  addEventListener('resize',ubicar);
  function iniciarRecorrido(){
    flipShell.openLauncher(false); flipShell.goModule('cam'); _toggleCamEdit(false);
    mostrarParada(0);
  }
  async function repetirRecorrido(){
    guia.close(); pendiente=false;
    if(!$('splash').classList.contains('hidden'))await _bootFromSplash();
    if(!$('splash').classList.contains('hidden'))return;
    iniciarRecorrido();
  }
  function permisoCam(){
    if(!pendiente || leer('flip.primera.vista') || flipShell.module()!=='cam')return;
    pendiente=false; sesionInicial=true; iniciarRecorrido();
    estudio?.permiso();
  }
  const accionesSinCamara=new Set(['instalar','offline','respaldo','mudanza','interfaz','objeto','principal','oscuro','carrete','guardar','plantillas','paleta','estudio']);
  async function destino(d){
    const a=d.accion;
    if(a==='plantillas'){mostrarPlantillas();return;}
    if(a==='estudio'){flipShell.abreEstudio();return;}   // (estudio-uno: ESTUDIO es su propia página)
    if(a==='instalar'){instalarApp();return;}
    if(a==='offline'){
      const cache=window.caches && (await caches.keys()).find(k=>k.startsWith('flipnote-filter-'));
      const lista=cache && await caches.open(cache);
      const listaOk=navigator.serviceWorker?.controller && lista && await lista.match('./index.html') && await lista.match('./guia.js');
      info('Sin conexión',listaOk?'La cámara y la guía ya están guardadas en este aparato.':'Mantén FLIP abierta con conexión hasta que termine de guardarse.');return;
    }
    if(a==='respaldo' || a==='mudanza'){ $('mudanzaAbrir').click();return; }
    const portada=!$('splash').classList.contains('hidden');
    if(portada && !accionesSinCamara.has(a)){
      pendiente=false;
      if(['cam','portal','ascii','sflow','scrash'].includes(d.modulo)) {
        await _bootFromSplash();
        if(!vid.videoWidth && d.modulo==='cam')return false;
      }
      else $('splash').classList.add('hidden');
    }
    if(a==='paleta'){flipPiel.set('interfaz');flipPiel.paleta(d.paleta);if(!portada)flipShell.openLauncher(true);return;}
    if(a==='interfaz' || a==='objeto'){flipPiel.set(a);if(!portada)flipShell.openLauncher(true);return;}
    if(a==='principal' || a==='oscuro'){flipRollo.setTheme(a);if(!portada)flipShell.openLauncher(true);return;}
    if(a==='carrete' || a==='guardar'){if(portada){$('splash').classList.add('hidden');volverAPortada=true;}flipShell.openViewer(true);return;}
    if(typeof _flipEnsure==='function'){
      try { await _flipEnsure([...(_flipModuleAssets[d.modulo]||[]),...(_flipCameraAssets[d.familia]||[])]); }
      catch(error){ _flipLoadError(error);return false; }
    }
    flipShell.goModule(d.modulo);
    if(d.pagina)return abrirPagina(d);
    if(d.modulo==='cam')return prepararCamara(d);
  }

  function abrirPagina(d){
      if(d.modulo==='stage'){
        $('rigTaller').click();document.querySelector('#rigTabs [data-page="'+d.pagina+'"]').click();
      } else if(d.modulo==='portal')document.querySelector('#deckLooks [data-look="'+d.pagina+'"]').click();
  }

  async function prepararCamara(d){
    const a=d.accion;
    _toggleCamEdit(false);
    if(d.familia){
      const v=CAM_FAMILIES[d.familia].variants;
      if(!(camFamily==='CLON' && (a==='pasar' || a==='recibir')))flipShell.pickCam(d.familia,v.some(v=>v.id===d.variante)?d.variante:v[0].id);
    }
    if((camMode==='video')!==(a==='video')) $('deckModeSwitch').click();
    if(d.seccion){
      _toggleCamEdit(true);await new Promise(requestAnimationFrame);flipConsole.sync();flipConsole.section(d.seccion);
      if(!$(d.control)?.closest('.cs-slot')?.hidden) flipConsole.knob(d.control)?.focus();
      else {info(d.control==='filmIso'?'ISO':'Mando de cámara','Este control depende de lo que permita el sensor de tu celular.');return false;}
    }
    if(['texto','gif','firma'].includes(a)){
      const teclas=[...document.querySelectorAll('[data-pixel="'+a+'"]')];
      const tecla=teclas.find(k=>k.getClientRects().length) || teclas[0];
      if(tecla?.getAttribute('aria-pressed')!=='true')tecla?.click();
    }
    if(a==='texturas')flipTexturas.gallery(true);
    if(a==='invertir' && $('reaccionInvertir').getAttribute('aria-pressed')!=='true')$('reaccionInvertir').click();
    const botonesFilm={lut:'filmLut',archivos:'filmFiles',falso:'btnFilmFalso',proteger:'btnFilmProteger',doble:'btnFilmDoble',flash:'btnFilmFlash'};
    if(botonesFilm[a]){
      _toggleCamEdit(true);await new Promise(requestAnimationFrame);
      // (v166: las teclas de captura de FILM viven en la pestaña TOMA de Parámetros)
      flipConsole.section(['lut','archivos'].includes(a)?'film-out':'toma');
      const key=$(botonesFilm[a]);
      if(key.hidden){info(key.textContent,'Este mando necesita un sensor compatible.');return false;}
      if(key.hasAttribute('aria-pressed') && key.getAttribute('aria-pressed')!=='true')key.click();
      else key.focus();
    }
    if(a==='cuadro')$('gesCuadro').click();
    if(a==='rafaga' && !flipFavoritos.varios(true)){info('VARIOS','Guarda tus looks con la estrella para elegirlos juntos.');return false;}
    if(a==='pasar' || a==='recibir'){
      flipClon.gallery(true);
      if(a==='pasar' && !flipClon.current())return false;
      document.querySelector('[data-clon="'+a+'"]')?.click();
    }
    if(a==='escucha' || a==='golpe'){if(!await flipEscucha.set(true))return false;if(a==='golpe')flipEscucha.golpe(true);}
  }
  async function probar(f){
    const eraPlantilla=primera.open, manual=guia.open; if(manual){posicion=lista.scrollTop;guia.close();}
    if(primera.open)primera.close();
    if(f.destino.accion!=='plantillas' && !accionesSinCamara.has(f.destino.accion)){
      if(pendiente)sesionInicial=true;
      pendiente=false;guardar('flip.primera.vista','1');
    }
    const nuevaPrueba=!probadas.has(f.id);
    if(await destino(f.destino)===false)return;
    if(eraPlantilla){
      flipFavoritos.varios(false);
      if(window.flipPixel?.enCam() && flipPixel.state().lamina.gif)flipPixel.acciones.gif();
    }
    probadas.add(f.id);guardar('flip.guia.probadas',JSON.stringify([...probadas]));
    estudio?.prueba(f.id,manual && nuevaPrueba);
  }
  let estudio=null;
  if(new URLSearchParams(location.search).get('medir')==='1'){
    let inicio=null,toques=0,guiaInicio=null; const tres=new Set(), resultados={};
    let dedo;
    document.addEventListener('pointerdown',e=>{if(e.isPrimary && e.isTrusted)dedo=[e.pointerId,e.clientX,e.clientY];},true);
    document.addEventListener('pointerup',e=>{if(inicio!==null && e.isTrusted && dedo?.[0]===e.pointerId && Math.hypot(e.clientX-dedo[1],e.clientY-dedo[2])<15)toques++;dedo=null;},true);
    estudio={alCerrarFoto(){if(guiaInicio===null && resultados.foto)guiaInicio=performance.now();},permiso(){inicio=performance.now();toques=0;},foto(){if(inicio!==null){resultados.foto={ms:Math.round(performance.now()-inicio),toques};inicio=null;}},
      prueba(id,manual){if(manual && guiaInicio!==null){tres.add(id);if(tres.size===3 && !resultados.guia)resultados.guia={ms:Math.round(performance.now()-guiaInicio),fichas:[...tres]};}},
      resultados};
    window.flipMedirPrimera=estudio;
  }
  const enlace=new URL(location.href);
  if(enlace.searchParams.get('guia')==='1'){enlace.searchParams.delete('guia');history.replaceState(null,'',enlace); abrirGuia();}
  window.flipGuia={permiso:permisoCam,vista(blob){estudio?.foto();vista(blob);},cerrarCarrete};
})();
