// FLIP · piel INTERFAZ («Silueta»). Va después de shell.js y solo añade: no cambia qué hace
// ningún mando. Pone lo que la piel necesita y la carcasa de objeto no tiene:
//   · el selector de piel (INTERFAZ de fábrica, OBJETO como alternativa; se recuerda);
//   · el disparador con la silueta de la cámara, que cierra el ojo al pulsarlo;
//   · la cabecera de la banda (variante + «cámaras y filtros») y su cajón;
//   · los puntos de la tira de cámaras y el estado del micrófono (v137: sin rótulo TOMA ni placa).
// Los estilos están en silueta.css y cuelgan de body[data-piel="interfaz"].
(() => {
  'use strict';
  const shell = window.flipShell;
  if (!shell) return;
  const { el, icon } = shell;
  const $ = id => document.getElementById(id);
  const KEY = 'flip.piel';
  const body = document.body, deck = $('camDeck'), launcher = $('shellLauncher');
  const variants = $('deckVariants'), looks = $('deckLooks'), shutter = $('deckShutter');

  // ── El disparador ──────────────────────────────────────────────────────────
  // Las tres capas del símbolo, con el guiño a la izquierda y el ojo abierto a la derecha. Al
  // pulsar, el ojo abierto se cierra un instante: la cámara guiña. Grabando, la cara deja paso
  // al cuadrado de detener.
  const CUERPO = 'M6 27Q7 18 17 17H19L23 11Q25 8 29 8H42Q47 8 49 13L51 17Q58 18 59 25L61 40Q63 53 51 55L18 59Q7 60 5 49L4 39Q3 32 6 27Z';
  // Las tres capas del símbolo, de atrás hacia delante. En la piel INTERFAZ cada una lleva su color
  // (verde, rojo, azul) y el cajón de la cámara puesta decide cuál va enfrente (silueta.css, data-grupo).
  const CAPAS = [['atras', 8.8, 9.6], ['medio', 4.4, 4.8], ['frente', 0, 0]];
  const ZONAS = ['frente', 'medio', 'atras'], GRUPOS = ['film', 'digital', 'custom'];
  // enfrente / en medio / atrás, por cajón: rotación del mismo trío
  const ORDEN = { film: ['verde', 'rojo', 'azul'], digital: ['rojo', 'azul', 'verde'], custom: ['azul', 'verde', 'rojo'] };
  // El cuerpo y las máscaras pertenecen al mismo SVG. Recortar el atlas en el
  // grupo deja la ventana fija al desplazar la imagen hasta la versión compacta.
  const ventana = atributos => `<g transform="translate(-4 -4)" clip-path="url(#siVentanaCuerpo)"><image ${atributos} width="160" height="92" preserveAspectRatio="none"/></g>`;
  const capas = pinta => CAPAS.map(([n, x, y]) => `<path${pinta ? ` class="capa-${n}" fill="var(--si-masc-${n}, var(--flip-acento, #3D5FE6))"` : ''} transform="translate(${x} ${y})" d="${CUERPO}"/>`).join('');
  shutter.insertAdjacentHTML('beforeend', `
    <svg class="silueta" viewBox="0 0 88 84" aria-hidden="true">
      <defs>
        <clipPath id="siVentanaCuerpo" clipPathUnits="userSpaceOnUse"><rect width="96" height="92"/></clipPath>
        ${ZONAS.map(z => `<mask id="siZona-${z}" x="-4" y="-4" width="96" height="92" maskUnits="userSpaceOnUse" style="mask-type:alpha">${ventana(`class="si-zona" data-zona="${z}"`)}</mask>`).join('')}
        ${['verde', 'rojo', 'azul'].map(c => `<pattern id="siPatron-${c}" width="256" height="256" patternUnits="userSpaceOnUse"><image id="si-grano-masc-${c}" width="256" height="256"/></pattern>`).join('')}
      </defs>
      ${GRUPOS.map((g, i) => ventana(`${i ? '' : 'id="siCuerpo" '}class="horneada" data-grupo="${g}"`)).join('')}
      ${ZONAS.map(z => `<rect class="si-grano-cuerpo si-grano-${z}" x="-4" y="-4" width="96" height="92" mask="url(#siZona-${z})"/>`).join('')}
      <g transform="translate(-2.0139528 -5.7885711) scale(1.2463874)">
        <g fill="none" stroke="var(--flip-borde-disparador, none)" stroke-width="1.043" stroke-linejoin="round">${capas(false)}</g>
        <g class="capas">${capas(true)}</g>
        <g class="cara">
          <path id="siGuino" d="M13 35Q20 27 29 32Q33 35 30 38Q28 40 25 38Q21 35 17 39Q13 40 13 35Z" fill="var(--flip-tinta-acento, #FFF3DF)"/>
          <path id="siCerrado" class="cerrado" transform="translate(65.5 -1) scale(-1 1)" d="M13 35Q20 27 29 32Q33 35 30 38Q28 40 25 38Q21 35 17 39Q13 40 13 35Z" fill="var(--flip-tinta-acento, #FFF3DF)"/>
          <g class="ojo">
            <circle id="siOjo" cx="43" cy="34" r="8" fill="var(--flip-tinta-acento, #FFF3DF)"/>
            <g class="mira">
              <circle id="siPupila" class="pupila" cx="43" cy="34" r="4.3" fill="var(--flip-acento, #3D5FE6)"/>
            </g>
          </g>
        </g>
      </g>
      <rect id="siParar" class="parar" x="37.64" y="35.64" width="12.72" height="12.72" rx="1.7" fill="var(--flip-tinta-acento, #FFF3DF)"/>
    </svg>`);
  // El grano del cuerpo: cada zona (enfrente, en medio, atrás) lleva la tesela del color que le toca
  // en el cajón puesto. Es un atributo (una url(#…) en la hoja de estilos apuntaría a la hoja): se pone
  // aquí, sin rehornear nada, cuando cambia el cajón.
  const pintarGrupo = () => {
    const orden = ORDEN[body.dataset.grupo] || ORDEN.film;
    ZONAS.forEach((z, i) => shutter.querySelector('.si-grano-' + z).setAttribute('fill', 'url(#siPatron-' + orden[i] + ')'));
  };
  new MutationObserver(pintarGrupo).observe(body, { attributes: true, attributeFilter: ['data-grupo'] });
  pintarGrupo();
  // En la piel OBJETO la mascota es un render en volumen (shell.css): su ojo derecho va por capas
  // para moverse igual que este (mismas clases de estado en el disparador, mismas variables).
  shutter.insertAdjacentHTML('beforeend', '<span class="m3" aria-hidden="true"><span class="m3-ojo"><span class="m3-blanco"></span><span class="m3-mira"><span class="m3-pupila"></span></span></span><span class="m3-cerrado"></span></span>');
  // El guiño dura lo bastante para verse aunque el toque sea muy corto.
  let guinoTimer = 0;
  const guinar = () => {
    shutter.classList.add('guino');
    clearTimeout(guinoTimer);
    guinoTimer = setTimeout(() => shutter.classList.remove('guino'), 230);
  };
  shutter.addEventListener('pointerdown', guinar);
  shutter.addEventListener('click', guinar);
  // Donde no hay vibración (iPhone, escritorio), el disparo se ve: un retroceso corto.
  body.dataset.haptic = navigator.vibrate ? 'vib' : 'vis';
  shutter.addEventListener('click', () => { shutter.classList.remove('retroceso'); void shutter.offsetWidth; shutter.classList.add('retroceso'); setTimeout(() => shutter.classList.remove('retroceso'), 160); });
  // ── La mascota reacciona ── Siempre a algo que hace quien la usa; nunca se mueve sola.
  // Guardar: tras el disparo mantiene el ojo cerrado hasta que la toma aparece en TOMA.
  const galeria = $('deckGallery');
  let guardaTimer = 0;
  const guardado = () => { clearTimeout(guardaTimer); shutter.classList.remove('guarda'); };
  shutter.addEventListener('click', () => {
    if (body.classList.contains('cam-video') || body.classList.contains('is-recording')) return;
    shutter.classList.add('guarda');
    clearTimeout(guardaTimer);
    guardaTimer = setTimeout(guardado, 900);
  });
  if (galeria) new MutationObserver(() => { if (galeria.classList.contains('pop')) setTimeout(guardado, 120); }).observe(galeria, { attributes: true, attributeFilter: ['class'] });
  // El carrete: al pasar la tira de cámaras, mira hacia el lado al que la lleva el dedo (o la rueda).
  // Sigue el gesto, no el desplazamiento: al soltar, la tira se acomoda sola hacia atrás y eso no cuenta.
  const tira = $('deckLooks');
  let miraTimer = 0, miraLado = 0, dedoX = null;
  const mirar = lado => {
    if (lado && lado !== miraLado) { miraLado = lado; shutter.style.setProperty('--mira', String(lado * 1.9)); }
    clearTimeout(miraTimer);
    miraTimer = setTimeout(() => { miraLado = 0; shutter.style.removeProperty('--mira'); }, 260);
  };
  addEventListener('flip:paso-variante', event => mirar(event.detail));
  if (tira) {
    tira.addEventListener('wheel', event => { const d = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY; if (Math.abs(d) > 1) mirar(d > 0 ? 1 : -1); }, { passive: true });
    tira.addEventListener('touchstart', event => { dedoX = event.touches[0] ? event.touches[0].clientX : null; }, { passive: true });
    tira.addEventListener('touchmove', event => {
      const x = event.touches[0] ? event.touches[0].clientX : null;
      if (x == null || dedoX == null) return;
      const d = dedoX - x;                                       // el dedo va a la izquierda: llegan las cámaras de la derecha
      if (Math.abs(d) < 6) return;
      dedoX = x;
      mirar(d > 0 ? 1 : -1);
    }, { passive: true });
    tira.addEventListener('touchend', () => { dedoX = null; }, { passive: true });
  }
  // Agitar el teléfono la marea: la pupila da una vuelta (light.js avisa de la sacudida).
  let mareoTimer = 0;
  const marear = () => { shutter.classList.remove('mareo'); void shutter.offsetWidth; shutter.classList.add('mareo'); clearTimeout(mareoTimer); mareoTimer = setTimeout(() => shutter.classList.remove('mareo'), 700); };
  addEventListener('flip:sacudida', marear);
  // Fuera del disparador: su cara en los avisos del visor y, dormida, en la tecla TOMA mientras no
  // hay ninguna toma. Se dibuja una vez y la hoja de estilos la usa.
  const svgUrl = svg => 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
  const OJO_CERRADO = 'M13 35Q20 27 29 32Q33 35 30 38Q28 40 25 38Q21 35 17 39Q13 40 13 35Z';
  document.documentElement.style.setProperty('--si-mascota', svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="1 5 66 58"><path d="${CUERPO}" fill="#008048"/><path d="${OJO_CERRADO}" fill="#FFF3DF"/><circle cx="43" cy="34" r="8" fill="#FFF3DF"/><circle cx="43" cy="34" r="4.3" fill="#151727"/></svg>`));
  // Su silueta, en el encuadre del render en volumen (112 de lado, escala 1,62): recorta la capa de grano del disparador de OBJETO.
  document.documentElement.style.setProperty('--si-mascota-forma', svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.868 -0.368 69.136 69.136"><path d="${CUERPO}"/></svg>`));
  document.documentElement.style.setProperty('--si-mascota-dormida', svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="1 5 66 58"><path d="${CUERPO}" fill="none" stroke="#000" stroke-width="3.4" stroke-linejoin="round"/><path d="${OJO_CERRADO}"/><path transform="translate(65.5 -1) scale(-1 1)" d="${OJO_CERRADO}"/></svg>`));

  // La puerta principal de la portada (la única rellena de acento).
  const puerta = $('btnSplashOriginal');
  if (puerta) puerta.classList.add('principal');

  // ── Barra de arriba: la tecla de modo lleva la rejilla de «todos los modos» ──
  $('shellModule').insertAdjacentHTML('beforeend', '<svg class="si-rejilla" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="1.5" width="5" height="5" rx=".8"/><rect x="9.5" y="1.5" width="5" height="5" rx=".8"/><rect x="1.5" y="9.5" width="5" height="5" rx=".8"/><rect x="9.5" y="9.5" width="5" height="5" rx=".8"/></svg>');
  // El micrófono dice su estado como ficha (camara v137: sin «AUDIO» ni «Silencio»): el icono en una píldora de
  // acento cuando oye (micrófono abierto o ESCUCHA); su estado, para el lector de pantalla, en aria-label y data-oye.
  const mic = $('shellMic');
  if (mic && !mic.hidden) {
    const paint = () => {
      const estado = body.dataset.escucha === 'si' ? 'escucha' : mic.classList.contains('is-on') ? 'micrófono' : 'apagado';
      if (mic.dataset.oye !== estado) mic.dataset.oye = estado;
      const label = 'Micrófono: ' + (estado === 'escucha' ? 'escuchando el lugar' : estado === 'micrófono' ? 'encendido' : 'apagado');
      if (mic.getAttribute('aria-label') !== label) mic.setAttribute('aria-label', label);
    };
    new MutationObserver(paint).observe(mic, { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(paint).observe(body, { attributes: true, attributeFilter: ['data-escucha'] });
    paint();
  }

  // ── La banda: variante a la izquierda, «cámaras y filtros» a la derecha ─────
  const cabeza = el('div', { class: 'si-banda-cabeza' }, `
    <button class="si-variante" type="button"><b></b></button><i aria-hidden="true"></i>
    <button class="si-abrir" type="button" aria-controls="siCajon" aria-expanded="false" aria-label="Cámaras y filtros">${icon('chev')}</button>`);
  // (camara v137: sin «VARIANTE n/m», sin «CÁMARA» de relleno y «cámaras y filtros» se queda en su flecha)
  // El cajón sube sobre el visor: no cambia el tamaño de la imagen al abrirlo.
  // (modulos v137: sin la fila FILTROS: los filtros van en la fila de cámaras y filtros de la banda, siempre a la
  //  vista; aquí repetían lo mismo con otro dibujo. El cajón se queda con las variantes y ESCUCHA.)
  const cajon = el('div', { class: 'si-cajon', id: 'siCajon' }, `
    <div class="si-cajon-fila si-cajon-variantes"></div>`);
  const hueco = document.createComment('variantes');           // dónde viven las variantes en la piel OBJETO
  variants.before(hueco);
  const picker = document.querySelector('#navPicker .nav-panel');
  deck.prepend(cabeza);
  if (picker) picker.append(cajon);
  else deck.prepend(cajon);
  const quickKeys = () => cabeza.classList.toggle('nav-quick', !!cabeza.querySelector('.si-rapidas:not([hidden])'));
  new MutationObserver(quickKeys).observe(cabeza, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });

  const abrir = open => {
    if (picker) return;
    body.classList.toggle('banda-abierta', open);
    cabeza.querySelector('.si-abrir').setAttribute('aria-expanded', String(open));
    // La variante puesta, a la vista aunque la fila se deslice.
    if (open) requestAnimationFrame(() => { const on = variants.querySelector('[data-variant].is-on'); if (on) variants.scrollLeft = Math.max(0, on.offsetLeft + on.offsetWidth - variants.clientWidth + 8); });
    if (open) cajon.querySelectorAll('[data-filtro]').forEach(chip => { const on = chip.dataset.filtro === shell.module(); chip.classList.toggle('is-on', on); chip.setAttribute('aria-pressed', String(on)); });
  };
  cabeza.querySelector('.si-abrir').addEventListener('click', () => abrir(!body.classList.contains('banda-abierta')));
  // Un toque en la variante pasa a la siguiente (DÍA → NOCHE → FLASH…): lo más usado, a un toque.
  // Una cámara sin variantes no tiene a dónde pasar: abre el cajón.
  cabeza.querySelector('.si-variante').addEventListener('click', () => {
    const keys = [...variants.querySelectorAll('[data-variant]')];
    if (keys.length < 2) return abrir(!body.classList.contains('banda-abierta'));
    keys[(keys.findIndex(key => key.classList.contains('is-on')) + 1) % keys.length].click();
  });
  cajon.addEventListener('click', event => {
    const chip = event.target.closest('[data-filtro]');
    if (!chip) return;
    abrir(false);
    shell.goModule(chip.dataset.filtro);
  });
  // La cámara elegida lleva una flecha: tocarla otra vez abre el mismo cajón.
  looks.addEventListener('click', event => {
    const tile = event.target.closest('.look');
    if (tile && tile.classList.contains('is-on') && body.dataset.piel === 'interfaz') abrir(!body.classList.contains('banda-abierta'));
  }, true);
  // Tocar fuera (el visor, la barra) lo cierra.
  addEventListener('pointerdown', event => {
    if (body.classList.contains('banda-abierta') && !event.target.closest('#siCajon, .si-banda-cabeza, .look.is-on')) abrir(false);
  }, true);
  new MutationObserver(() => { if (body.dataset.tab !== 'cam') abrir(false); }).observe(body, { attributes: true, attributeFilter: ['data-tab'] });

  function pintarBanda() {
    const on = variants.querySelector('[data-variant].is-on'), count = variants.querySelectorAll('[data-variant]').length;
    const tile = looks.querySelector('.look.is-on');
    const name = cabeza.querySelector('.si-variante b');
    // Una cámara sin variantes dice su nombre: la banda nunca queda con un hueco.
    cabeza.querySelector('.si-variante').setAttribute('aria-label', count > 1 && on ? 'Variante ' + on.textContent.trim() + '. Toca para pasar a la siguiente' : 'Cámaras y filtros');
    const antes = name.textContent;
    name.textContent = count > 1 && on ? on.textContent.trim() : (tile ? tile.textContent.trim() : '');
    // La variante nueva entra como una solapa (solo si cambió de verdad).
    if (antes && antes !== name.textContent) { name.classList.remove('pasa'); void name.offsetWidth; name.classList.add('pasa'); }
    cajon.querySelector('.si-cajon-variantes').hidden = count < 2;
  }
  let pintarPendiente = false;
  const pintarLuego = () => { if (pintarPendiente) return; pintarPendiente = true; queueMicrotask(() => { pintarPendiente = false; pintarBanda(); }); };
  new MutationObserver(pintarLuego).observe(variants, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  new MutationObserver(pintarLuego).observe(looks, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] });

  // ── Botonera ──────────────────────────────────────────────────────────────────
  // (camara v137: sin el rótulo TOMA —la miniatura ya enseña la última toma— y sin la placa «FLIP · FL-27» del
  //  pie, ni su doble guiño: el modelo repetido y el logo junto a la mascota eran relleno; el sitio es del visor)
  const gallery = $('deckGallery');
  const toma = el('div', { class: 'si-toma' });
  gallery.before(toma);
  toma.append(gallery);

  // Cada barra de esta piel lleva su grano de fondo: el cajón y la botonera de los demás modos son
  // barras que la piel OBJETO no cuenta (allí el grano les llega de la carcasa de fondo).
  // La consola de perillas también: sin su capa quedaba lisa en medio de una pantalla con grano.
  for (const host of [cajon, $('modeDeck'), $('palettes')]) if (host && !host.querySelector(':scope > .grano')) host.appendChild(el('i', { class: 'grano', 'aria-hidden': 'true' }));
  // …y su grano de encima, el que va sobre la letra y los iconos (el cajón, solo si no vive ya dentro de
  // una hoja que lo lleva: dos capas juntas serían el doble de grano).
  const sobre = host => { if (host && !host.querySelector(':scope > .grano-sobre')) host.appendChild(el('i', { class: 'grano-sobre', 'aria-hidden': 'true' })); };
  for (const host of [picker ? null : cajon, $('modeDeck'), $('palettes')]) sobre(host);
  // La galería de looks de CLON (la hace clon.js al usarla por primera vez) también es una hoja con su
  // grano; y su capa de PASAR/RECIBIR, que la tapa, lleva el suyo (por debajo del QR: silueta.css).
  const granoColor = () => {
    // (los dos rieles del marco llevan también el grano de encima, sobre sus iconos; las muestras de color
    //  van por encima de él: silueta.css. Solo si el riel ancla su capa: nunca una capa suelta sobre el visor.
    //  El que ya la lleva no se vuelve a medir: esto corre con cada cambio de clase de la página.)
    for (const riel of [$('gesColor'), $('gesRiel')]) if (riel && !riel.querySelector(':scope > .grano-sobre') && getComputedStyle(riel).position !== 'static') sobre(riel);
    const gc = $('gesColor');
    if (!gc) return;
    let l = gc.querySelector(':scope > .grano');
    if (!l) { l = el('i', { class: 'grano', 'aria-hidden': 'true' }); gc.appendChild(l); }
    l.hidden = body.dataset.piel !== 'interfaz';
  };
  const granoGaleria = () => {
    const g = body.dataset.piel === 'interfaz' && $('clonGaleria');
    if (g) for (const host of [g, g.querySelector('#clonCapa')]) {
      if (host && !host.querySelector(':scope > .grano')) host.appendChild(el('i', { class: 'grano', 'aria-hidden': 'true' }));
      sobre(host);
    }
    granoColor();
  };
  new MutationObserver(granoGaleria).observe(body, { attributes: true, attributeFilter: ['class', 'data-piel'] });
  requestAnimationFrame(granoColor);

  // ── El grano: tamaño constante en px CSS (256 × 256 px CSS en todas las densidades) ──
  // La tesela (208 × 208) se pinta a 256 px CSS con escalado suave: su FWHM (1.5–1.9 px CSS) no
  // cambia entre densidad 1, 2, 2.625 y 3.
  document.documentElement.style.setProperty('--si-grano-tam', '256px');

  // ── El grano de encima: el que muerde la letra y los iconos ──────────────────
  // La referencia lleva el grano también DENTRO de la tinta (~2 % de luminancia en la letra negra). La
  // capa de grano de la tierra va por debajo de la letra; esta va por encima (shell.js monta una por
  // barra y por hoja, .grano-sobre, y silueta.css la pinta). Una tesela neutra de 208 × 208, a 256 px
  // CSS como todas, con motas gaussianas por texel y alfa proporcional a |z|: en claro, motas claras que
  // muerden lo oscuro (la letra) y, muy leves, motas oscuras; en oscuro, solo motas oscuras, que muerden
  // la letra clara y sobre la tierra oscura no se ven (ninguna la oscurece). Se hornean una vez: no
  // dependen de la paleta. El alfa va dividido por la opacidad de MEDIO (.67): silueta.css la escala
  // por nivel (SUAVE y MARCADO, en la misma proporción que el grano de abajo). Fuerza: ~2 % de luminancia
  // dentro de la letra (medido a densidad 3). Sus motas, de un solo lado, corren un poco el tono medio de lo
  // que tapan: las teselas de las piezas (granoPiezas) lo devuelven, y así las piezas no se velan.
  const SOBRE = { claro: { claras: 0.068, oscuras: 0.013, escala: 1 }, oscuro: { claras: 0, oscuras: 0.062, escala: 0.67 / 0.405 } };
  const MOTA_CLARA = [250, 244, 228], MOTA_OSCURA = [26, 28, 20];
  (() => {
    const N = 208, MEDIO = 0.67, CLARA = MOTA_CLARA, OSCURA = MOTA_OSCURA;
    const tesela = (claras, oscuras, semilla) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = N;
      const g = cv.getContext('2d'), img = g.createImageData(N, N), d = img.data;
      let s = semilla;
      const u = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) + 0.5) / 4294967296; };
      for (let i = 0; i < N * N; i++) {
        const z = Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()), c = z > 0 ? CLARA : OSCURA;
        d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2];
        d[i * 4 + 3] = Math.round(255 * Math.min(1, Math.abs(z) * (z > 0 ? claras : oscuras) / MEDIO));
      }
      g.putImageData(img, 0, 0);
      return new Promise(res => cv.toBlob(res));
    };
    const hornear = async () => {
      const [claro, oscuro] = await Promise.all([tesela(SOBRE.claro.claras, SOBRE.claro.oscuras, 90210), tesela(SOBRE.oscuro.claras, SOBRE.oscuro.oscuras, 90210)]);
      const root = document.documentElement.style;
      if (claro) root.setProperty('--si-g-sobre-claro', 'url("' + URL.createObjectURL(claro) + '")');
      if (oscuro) root.setProperty('--si-g-sobre-oscuro', 'url("' + URL.createObjectURL(oscuro) + '")');
      if (claro && oscuro) body.classList.add('si-grano-sobre');
    };
    if (window.requestIdleCallback) requestIdleCallback(hornear, { timeout: 300 }); else setTimeout(hornear, 30);
  })();

  // ── El canto comido por el grano ─────────────────────────────────────────────
  // Ninguna forma de esta piel tiene filo: su canto es una franja de ~2 px donde el grano decide,
  // punto a punto, si es forma o fondo. Eso no lo da el CSS sin costarle cuadros al visor (un filtro
  // SVG o un desenfoque por pieza se recalculan al deslizar), así que se hornea una vez: por cada color
  // y radio, una textura de nueve cortes con el canto DIFUMINADO CON GRANO: la forma se apaga de dentro
  // afuera y, encima, un punteado cuyo umbral lo pone un ruido azul (brand/silueta/azul.png, el mismo
  // del grano de la superficie), con los puntos aislados y parejos. Es un desenfoque con textura, como
  // el de la referencia: ni un filo ni un tramado duro de imprenta. Se hornea a la densidad de la pantalla (un punto de la textura, un punto físico). Las
  // aristas se repiten con border-image-repeat: repeat y el canto mide lo mismo en una tecla de 44 px
  // que en una hoja de 390. silueta.css las pinta en el ::before de cada pieza, sobre su núcleo liso
  // (variables --si-f-*, --si-sl-*). Se hornea al arrancar, en ratos libres que no frenan ningún
  // cuadro; otra vez al cambiar de tema y si cambia la densidad. Mientras tanto las piezas se ven con
  // su núcleo liso (radio y color).
  const horno = (() => {
    const E_CSS = 48;
    // [nombre, color, radio en px CSS, forma]: «r» rectángulo redondo (vale de píldora: la escala la
    // pone el navegador), «h» hoja que sube (canto solo arriba), «m» marco que entra hacia una foto.
    const PIEZAS = [
      ['tecla', '--si-tecla', 22, 'r'], ['tinta', '--si-tinta', 22, 'r'], ['acento', '--si-acento', 22, 'r'], ['acento-osc', '--si-acento-pulsado', 22, 'r'],
      ['marfil', '--si-marfil', 22, 'r'], ['peligro', '--si-peligro', 22, 'r'], ['pildora', '--si-visor-pildora', 22, 'r'],
      ['banda-tecla', '--si-banda-tecla', 22, 'r'], ['banda-ficha', '--si-banda-ficha', 22, 'r'], ['banda', '--si-banda', 22, 'r'], ['carta', '--si-carta', 22, 'r'], ['banda-carta-22', '--si-banda-carta', 22, 'r'],
      ['banda-carta', '--si-banda-carta', 16, 'r'], ['acento-16', '--si-acento', 16, 'r'], ['tecla-12', '--si-tecla', 12, 'r'], ['acento-12', '--si-acento', 12, 'r'],
      ['banda-tecla-12', '--si-banda-tecla', 12, 'r'],               // Galería vacía en cámara, mismo perfil que en los otros modos
      ['tecla-10', '--si-banda-tecla', 10, 'r'], ['captura-activa-10', '--si-captura-activa', 10, 'r'],
      ['pista', '--si-banda', 8.5, 'r'],                            // Foto/Video, 34 × 17
      ['banda-tecla-8', '--si-banda-tecla', 8, 'r'], ['acento-8', '--si-acento', 8, 'r'],
      ['seleccion-8', '--si-seleccion', 8, 'r'],                    // teclas y fichas de Parámetros
      ['hoja', '--si-banda', 26, 'h'], ['hoja-clara', '--si-fondo', 26, 'h'], ['marco-mini', '--si-banda', 12, 'm'],
      ['marco-mini-on', '--si-acento', 12, 'm'], ['marco-strip', '--si-banda-tecla', 6, 'm'], ['marco-strip-on', '--si-acento', 6, 'm'],
      ['marco-paleta', '--si-banda', 8, 'm'], ['marco-paleta-on', '--si-acento', 8, 'm'],
      ['acento-hondo', '--si-acento-hondo', 22, 'r'],               // las variantes sobre la tarjeta verde del lanzador
      ['suave', '--si-suave', 22, 'r'],                             // de noche, las teclas de una carta apagada del lanzador
      ['mascota', null, 0, 'mascota'],                              // el cuerpo del disparador, con el mismo canto limpio
    ];
    // El canto mide en px CSS: el corte de cada radio (R + 2 de margen para la caída que sale de la pieza).
    const CORTES = { 22: 24, 16: 18, 12: 14, 10: 12, 8.5: 10.5, 8: 10, 6: 8, h26: 28 };
    let escala = 0, urls = [], vuelta = 0, horneadas = 0, ms = 0, timer = 0, azul = null;
    // Los rangos del ruido azul (128 × 128, toroidal). Si la imagen no llega, vale un ruido blanco de
    // la misma forma: el canto sale punteado igual, solo que menos parejo.
    const AZ = 128;
    const cargaAzul = new Promise(listo => {
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = c.height = AZ;
          const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, AZ, AZ);
          const d = g.getImageData(0, 0, AZ, AZ).data, r = new Float32Array(AZ * AZ);
          for (let i = 0; i < r.length; i++) r[i] = (d[i * 4] + 0.5) / 256;
          azul = r;
        } catch (_) {}
        listo();
      };
      img.onerror = listo;
      img.src = './brand/silueta/azul.png';
    });
    const blanco = (() => { const r = new Float32Array(AZ * AZ); let seed = 27019; for (let i = 0; i < r.length; i++) r[i] = ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) + 0.5) / 4294967296; return r; })();
    // el umbral de un punto (0…1), con un desfase para sacar del mismo ruido dos repartos que no coinciden
    const umbral = (x, y, dx, dy) => (azul || blanco)[(((y + (dy || 0)) % AZ + AZ) % AZ) * AZ + ((x + (dx || 0)) % AZ + AZ) % AZ];
    // Canto limpio y angosto (Ticket 36 · Ley de Integración R1/R2): caída monotónica de ~1.8 px CSS
    // (10–90 %) que iguala el diámetro del grano (FWHM ~1.78 px CSS), sin aureola y sin ondulación de
    // fieltro (DESHILACHA = 0). BLANDO = 0.88 mezcla suavizado continuo con un toque leve de ruido azul.
    const DENTRO = 1.45, FUERA = 1.55, BLANDO = 0.88;
    const funde = (p, u) => BLANDO * p + (u < p ? 1 - BLANDO : 0);
    const cae = t => t * t * (3 - 2 * t);
    const punto = (q, u) => (q <= -DENTRO ? 1 : q >= FUERA ? 0 : funde(cae((FUERA - q) / (FUERA + DENTRO)), u));
    // (el mismo texto da siempre el mismo color: cada uno se pinta y se lee una sola vez, en un solo lienzo)
    let gota = null; const vistos = new Map();
    const rgba = css => {
      let q = vistos.get(css);
      if (!q) {
        if (!gota) { const c = document.createElement('canvas'); c.width = c.height = 1; gota = c.getContext('2d', { willReadFrequently: true }); }
        gota.clearRect(0, 0, 1, 1); gota.fillStyle = '#000'; gota.fillStyle = css; gota.fillRect(0, 0, 1, 1);
        if (vistos.size >= 256) vistos.clear();
        vistos.set(css, q = gota.getImageData(0, 0, 1, 1).data);
      }
      return q.slice();
    };
    // Una textura de nueve cortes. Se hornea a la densidad de la pantalla: un punto de la textura es un
    // punto físico (el corte se redondea a puntos enteros y la escala sale de ahí). La forma tiene su
    // contorno a 2 px CSS del borde de la textura (lo que sale con border-image-outset).
    function hornear(color, rCss, forma, sl, E, perfiles) {
      const [cr, cg, cb, ca] = color, s = sl / ((forma === 'h' ? 26 : rCss) + 2);
      const out = 2 * s, R = rCss * s;
      const W = 2 * sl + E, H = forma === 'h' ? sl + E : W;
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const g = cv.getContext('2d'), img = g.createImageData(W, H), d = img.data;
      const clave = forma + rCss;
      let perfil = perfiles.get(clave);
      if (!perfil) {
        // En oscuro, ensanchar apenas la caída de ficha y pista y cerrar la de
        // captura. Se escala la distancia, no el radio ni el cruce del contorno.
        const noche = forma === 'r' && body.dataset.tema === 'oscuro';
        const ajuste = noche && (rCss === 8 || rCss === 8.5) ? 0.94 : noche && rCss === 10 ? 1.04 : 1;
        perfil = new Float32Array(W * H);
        const bx = W / 2 - out, by = H / 2 - out;
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const px = Math.abs(x + 0.5 - W / 2) - (bx - R);
            const py = forma === 'h' ? (out + R) - (y + 0.5) : Math.abs(y + 0.5 - H / 2) - (by - R);
            const sdf = Math.hypot(Math.max(px, 0), Math.max(py, 0)) + Math.min(Math.max(px, py), 0) - R;
            perfil[y * W + x] = punto((forma === 'm' ? -sdf : sdf) / s * ajuste, umbral(x, y));
          }
        }
        perfiles.set(clave, perfil);
      }
      for (let px = 0; px < perfil.length; px++) {
        const i = px * 4;
        d[i] = cr; d[i + 1] = cg; d[i + 2] = cb; d[i + 3] = Math.round(ca * perfil[px]);
      }
      g.putImageData(img, 0, 0);
      return cv;
    }
    // La mascota (el disparador): mismo lenguaje de canto limpio que todas las demás piezas, sin rocío
    // de tinta ni aureola. Tres capas de tres colores: cada capa tiene su propia distancia con signo y su
    // canto blando punteado (otro reparto del ruido azul por capa), y se componen de atrás hacia delante,
    // así que el canto ENTRE capas es el mismo que el del contorno, no un filo. Salen de una vez las tres
    // composiciones (una por cajón: cambiar de cajón no rehornea nada) y las tres zonas que se ven de
    // cada capa (blancas, con su alfa), que recortan el grano del cuerpo. La horneada va en pasos (cada capa,
    // cada composición y las zonas), cada uno en su rato libre: de un tirón eran ~80 ms seguidos con la CPU ×4.
    // Lo horneado se aplica con todo lo demás, a la vez, al final (todas): nunca se ve a medias.
    const MARGEN = 4;                                               // px CSS de aire para el canto limpio
    const DESFASE = { atras: [37, 71], medio: [83, 19], frente: [0, 0] };
    function medidasMascota(s) {
      const W = Math.round((88 + 2 * MARGEN) * s), H = Math.round((84 + 2 * MARGEN) * s);
      return { W, H, w: Math.round(W * 2 / 3), h: Math.round(H * 2 / 3) };
    }
    function hornearMascota(s, colores, sale) {
      const { W, H, w, h } = medidasMascota(s), fin = W * H + w * h;
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const g = cv.getContext('2d', { willReadFrequently: true });
      const cuerpo = new Path2D(CUERPO);
      const R2 = Math.SQRT2, distancia = (dentro, clase) => {
        const t = new Float32Array(W * H);
        for (let i = 0; i < t.length; i++) t[i] = dentro[i] === clase ? 0 : 1e9;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const i = y * W + x; let v = t[i]; if (!v) continue;
          if (x) v = Math.min(v, t[i - 1] + 1);
          if (y) { v = Math.min(v, t[i - W] + 1); if (x) v = Math.min(v, t[i - W - 1] + R2); if (x < W - 1) v = Math.min(v, t[i - W + 1] + R2); }
          t[i] = v;
        }
        for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
          const i = y * W + x; let v = t[i]; if (!v) continue;
          if (x < W - 1) v = Math.min(v, t[i + 1] + 1);
          if (y < H - 1) { v = Math.min(v, t[i + W] + 1); if (x < W - 1) v = Math.min(v, t[i + W + 1] + R2); if (x) v = Math.min(v, t[i + W - 1] + R2); }
          t[i] = v;
        }
        return t;
      };
      const alfa = {};
      const lienzo = pinta => {
        const c = document.createElement('canvas'); c.width = W + w; c.height = H;
        const cx = c.getContext('2d'), d = new Uint8ClampedArray(fin * 4);
        pinta(d);
        cx.putImageData(new ImageData(d.subarray(0, W * H * 4), W, H), 0, 0);
        cx.putImageData(new ImageData(d.subarray(W * H * 4), w, h), W, 0);
        return c;
      };
      // lo que se ve de cada capa (enfrente entera; en medio, lo que no tapa la de enfrente; atrás, el resto)
      const tapa = { frente: () => 1, medio: i => 1 - alfa.frente[i], atras: i => (1 - alfa.frente[i]) * (1 - alfa.medio[i]) };
      // Los pasos, en orden; cada lienzo que sale va a sale(nombre, lienzo).
      return [
        // el alfa de cada capa sola, con su canto
        ...CAPAS.map(([nombre, cx, cy]) => () => {
          g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
          g.setTransform(s, 0, 0, s, MARGEN * s, MARGEN * s);
          g.translate(-2.0139528, -5.7885711); g.scale(1.2463874, 1.2463874); g.translate(cx, cy);
          g.fillStyle = '#000'; g.fill(cuerpo);
          const d = g.getImageData(0, 0, W, H).data, dentro = new Uint8Array(W * H);
          for (let i = 0; i < W * H; i++) dentro[i] = d[i * 4 + 3] >= 128 ? 1 : 0;
          const aDentro = distancia(dentro, 1), aFuera = distancia(dentro, 0), a = new Float32Array(fin), [dx, dy] = DESFASE[nombre];
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const i = y * W + x, q = (dentro[i] ? -(aFuera[i] - 0.5) : aDentro[i] - 0.5) / s;
            a[i] = punto(q, umbral(x, y, dx, dy));
            aDentro[i] = q;
          }
          // Muestrear la distancia con signo antes de aplicar la caída. El viewBox de
          // 88 se ve a 56 px (52 en horizontal). No se vuelve a rasterizar el trazado.
          const campo = aDentro;
          for (let y = 0; y < h; y++) {
            const py = (y + 0.5) * H / h - 0.5, fila = Math.floor(py), dy0 = py - fila;
            for (let x = 0; x < w; x++) {
              const px = (x + 0.5) * W / w - 0.5, col = Math.floor(px), dx0 = px - col;
              const i = fila * W + col;
              const arriba = campo[i] * (1 - dx0) + campo[i + 1] * dx0;
              const abajo = campo[i + W] * (1 - dx0) + campo[i + W + 1] * dx0;
              const q = arriba * (1 - dy0) + abajo * dy0;
              a[W * H + y * w + x] = punto(q * (56 / 88), umbral(x, y, dx, dy));
            }
          }
          alfa[nombre] = a;
        }),
        // una composición por cajón: de atrás hacia delante, alfa premultiplicado
        ...GRUPOS.map(grupo => () => {
          const [fr, me, at] = ORDEN[grupo].map(c => colores[c]), pila = [[at, alfa.atras], [me, alfa.medio], [fr, alfa.frente]];
          sale('mascota-' + grupo, lienzo(d => {
            for (let i = 0; i < fin; i++) {
              let r = 0, v = 0, b = 0, a = 0;
              for (const [c, al] of pila) { const k = al[i]; if (!k) continue; r = c[0] * k + r * (1 - k); v = c[1] * k + v * (1 - k); b = c[2] * k + b * (1 - k); a = k + a * (1 - k); }
              if (a > 0.004) { d[i * 4] = Math.round(r / a); d[i * 4 + 1] = Math.round(v / a); d[i * 4 + 2] = Math.round(b / a); d[i * 4 + 3] = Math.round(255 * a); }
            }
          }));
        }),
        // y las tres zonas
        () => {
          for (const zona of ZONAS) sale('mascota-' + zona, lienzo(d => {
            const a = alfa[zona], t = tapa[zona];
            for (let i = 0; i < fin; i++) { const k = a[i] * t(i); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = Math.round(255 * k); }
          }));
        },
      ];
    }
    const NOMBRES_MASCOTA = [...GRUPOS, ...ZONAS].map(n => 'mascota-' + n);
    // Se espera a un rato libre del hilo principal (o, como mucho, 150 ms); si en ese rato queda tiempo, se
    // hornea más de una textura seguida. Un paso que pesa más que una textura anuncia su peso (ms): solo sigue
    // en el mismo rato si cabe entero en lo que queda de él.
    let libre = null;
    const pausa = (peso = 6) => (libre && libre.timeRemaining() > peso ? Promise.resolve() : new Promise(res => (window.requestIdleCallback ? requestIdleCallback(d => { libre = d; res(); }, { timeout: 150 }) : setTimeout(() => { libre = null; res(); }, 16))));
    // (el de los pasos de la mascota: el del más lento la vez anterior; de entrada, algo más que lo medido con
    //  la CPU ×4, ~21 ms el primero)
    let pesoMascota = 24;
    const densidad = () => Math.min(4, Math.max(1, window.devicePixelRatio || 1));
    async function todas() {
      const mia = vuelta, t0 = performance.now();
      await cargaAzul;
      if (mia !== vuelta) return;
      const s = densidad(), E = Math.round(E_CSS * s);
      const cortes = Object.fromEntries(Object.entries(CORTES).map(([r, c]) => [r, Math.round(c * s)]));
      const codificando = [], perfiles = new Map();
      // La codificación del navegador puede esperar más que el dibujo. Ya puede ir horneándose la siguiente.
      const codifica = (n, forma, cv) => codificando.push(new Promise(resolve => cv.toBlob(blob => resolve({ nombre: n, forma, blob }), 'image/png')));
      let trabajo = 0;
      for (const [nombre, variable, r, forma] of PIEZAS) {
        await pausa(forma === 'mascota' ? pesoMascota : undefined);   // en ratos libres: ningún cuadro espera
        if (mia !== vuelta || body.dataset.piel !== 'interfaz') return;
        const color = (de, prop) => rgba(getComputedStyle(de).getPropertyValue(prop).trim() || '#000');
        if (forma === 'mascota') {
          const pasos = hornearMascota(s, Object.fromEntries(['verde', 'rojo', 'azul'].map(c => [c, color(body, '--si-masc-' + c)])), (n, cv) => codifica(n, forma, cv));
          let peso = 0;
          for (const [k, paso] of pasos.entries()) {
            if (k) {
              await pausa(Math.max(6, peso));
              if (mia !== vuelta || body.dataset.piel !== 'interfaz') return;
            }
            const t = performance.now();
            paso();
            peso = Math.max(peso, performance.now() - t);
            trabajo += performance.now() - t;
          }
          pesoMascota = Math.max(6, peso);
          continue;
        }
        const t = performance.now();
        // Las dos tintas de radio 10 comparten perfil. En estas caras basta un tramo repetible de 24 u.
        const tramo = r === 10 || r === 8.5 ? Math.round(24 * s) : E;
        const cv = hornear(color(body, variable), r, forma, cortes[forma === 'h' ? 'h26' : r], tramo, perfiles);
        trabajo += performance.now() - t;
        codifica(nombre, forma, cv);
      }
      const piezas = await Promise.all(codificando);
      if (mia !== vuelta || body.dataset.piel !== 'interfaz') return;
      const nuevas = [], props = [], mascota = {};
      for (const { nombre, forma, blob } of piezas) {
        if (!blob) continue;
        const url = URL.createObjectURL(blob);
        nuevas.push(url);
        if (forma === 'mascota') mascota[nombre] = url; else props.push(['--si-f-' + nombre, 'url("' + url + '")']);
      }
      // Todas a la vez: ninguna pieza se queda con la textura del tema de antes.
      const root = document.documentElement.style;
      for (const [k, v] of props) root.setProperty(k, v);
      for (const [r, c] of Object.entries(cortes)) root.setProperty('--si-sl-' + r.replace('.', '_'), String(c));
      // Respetar los redondeos físicos también a 2.6× y 3.4×. El original sigue midiendo 96 × 92.
      const { W, H, w, h } = medidasMascota(s);
      shutter.style.setProperty('--si-masc-escala', `${W / w}, ${H / h}`);
      for (const img of shutter.querySelectorAll('.silueta :is(.horneada, .si-zona)')) {
        const u = mascota['mascota-' + (img.dataset.grupo || img.dataset.zona)];
        img.setAttribute('width', 96 * (W + w) / W);
        if (u) img.setAttribute('href', u);
      }
      escala = s; horneadas = props.length + Object.keys(mascota).length; ms = Math.round(trabajo);
      const viejas = urls;
      urls = nuevas;
      // (las de antes se sueltan cuando la página ya pinta con las nuevas: ninguna URL queda viva sin uso)
      requestAnimationFrame(() => requestAnimationFrame(() => viejas.forEach(u => URL.revokeObjectURL(u))));
      body.classList.add('si-bordes-listos');
      dispatchEvent(new CustomEvent('flip:bordes', { detail: { escala: s, texturas: horneadas, ms, total: Math.round(performance.now() - t0) } }));
    }
    const pedir = () => {
      // La tinta ya cambió. Usa el fondo sólido del tema hasta poder cambiar todas las texturas juntas.
      body.classList.remove('si-bordes-listos');
      vuelta++;
      clearTimeout(timer);
      timer = setTimeout(() => { if (body.dataset.piel === 'interfaz') todas(); }, 40);
    };
    new MutationObserver(pedir).observe(body, { attributes: true, attributeFilter: ['data-tema', 'data-paleta'] });
    addEventListener('resize', () => { if (escala && densidad() !== escala) pedir(); });
    return { pedir, estado: () => ({ listo: body.classList.contains('si-bordes-listos'), escala, texturas: horneadas, vivas: urls.length, ms, azul: !!azul, piezas: PIEZAS.flatMap(p => (p[3] === 'mascota' ? NOMBRES_MASCOTA : [p[0]])) }), cargaAzul, umbral, punto, rgba, densidad };
  })();

  // Las piezas opacas reciben tinta calibrada para el valor que tienen debajo.
  // Las dos teselas de la tierra se conservan. El campo de las piezas se genera una
  // vez y las tintas se preparan al cambiar de paleta o tema, fuera del ciclo del visor.
  const granoPiezas = (() => {
    const lado = 208, medio = 0.67, paso = 4, amplitud = 14, tinte = 2;
    const anchoLut = 2 * tinte + 1;
    const tintas = ['tinta', 'fondo', 'banda-ficha', 'banda-tecla', 'tecla',
      'carta', 'acento', 'acento-pulsado', 'acento-hondo', 'marfil', 'visor-pildora', 'peligro',
      'masc-verde', 'masc-rojo', 'masc-azul', 'tinta-sola', 'suave'];
    // Lo que va por encima del grano de encima (la mascota, la perilla de FOTO/VIDEO) lleva teselas que no
    // compensan su velo: «-sola» es la misma tinta sin compensar.
    const SOLAS = new Set(['masc-verde', 'masc-rojo', 'masc-azul', 'tinta-sola']), fuente = t => t.replace(/-sola$/, '');
    const cv = document.createElement('canvas');
    cv.width = cv.height = lado;
    const g = cv.getContext('2d');
    const img = g.createImageData(lado, lado);
    const lineal = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    const srgb = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
    const limita = (v, min, max) => Math.max(min, Math.min(max, v));
    function lab(rgb) {
      const [r, v, b] = rgb.map(x => lineal(x / 255));
      const f = x => x > 0.008856 ? Math.cbrt(x) : (903.296296 * x + 16) / 116;
      const x = f((0.4124564 * r + 0.3575761 * v + 0.1804375 * b) / 0.95047);
      const y = f(0.2126729 * r + 0.7151522 * v + 0.0721750 * b);
      const z = f((0.0193339 * r + 0.1191920 * v + 0.9503041 * b) / 1.08883);
      return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
    }
    function deLab(l, a, b) {
      const f = v => v > 6 / 29 ? v ** 3 : (116 * v - 16) / 903.296296;
      const y0 = (l + 16) / 116;
      const x = 0.95047 * f(y0 + a / 500), y = f(y0), z = 1.08883 * f(y0 - b / 200);
      return [3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
        -0.9692660 * x + 1.8760108 * y + 0.0415560 * z,
        0.0556434 * x - 0.2040259 * y + 1.0572252 * z].map(v => limita(srgb(v), 0, 255));
    }
    let campo;
    function prepararCampo() {
      let semilla = 782091;
      const uniforme = () => {
        semilla ^= semilla << 13; semilla ^= semilla >>> 17; semilla ^= semilla << 5;
        return ((semilla >>> 0) + 0.5) / 4294967296;
      };
      function gauss() {
        const fase = uniforme() * 2 * Math.PI, radio = Math.sqrt(-2 * Math.log(uniforme()));
        return radio * Math.cos(fase);
      }
      return Uint16Array.from({ length: lado * lado }, () => {
        const l = limita(Math.round(gauss() * paso), -amplitud, amplitud);
        const a = limita(Math.round(gauss()), -tinte, tinte);
        const b = limita(Math.round(gauss()), -tinte, tinte);
        return ((l + amplitud) * anchoLut + a + tinte) * anchoLut + b + tinte;
      });
    }
    function hornear(color, oscuro, regimen) {
      if (!campo) campo = prepararCampo();
      const [l, a, b] = lab(color);
      const tecla = regimen === 'tecla', compensa = regimen !== 'sola';
      // Compensa la caída de amplitud del escalado bilineal a 256 px CSS.
      const sombra = l < 11;
      // Las teclas cruzan los umbrales de 75 y 35 entre paletas. En claro siguen
      // siendo papel y de noche reciben las mismas motas luminosas en las cuatro.
      const tierraOscura = oscuro && (tecla || l < 35);
      // (v157) El grano de encima vela un poco, en media, lo que tapa (motas de un solo lado): esta tesela
      // corre su media lo mismo al revés y la pieza, con las dos capas, conserva su tono. En sRGB, donde se
      // componen; en oscuro la de abajo va a .405 y la de encima a .67 (de ahí la escala). Y en las piezas
      // oscuras de día, que el grano de encima ya muerde de lleno, la de abajo baja un poco: el total queda
      // donde estaba.
      const S = oscuro ? SOBRE.oscuro : SOBRE.claro;
      const base = tierraOscura || !compensa ? color : color.map((c, k) => limita(c - 0.3989 * (S.claras * (MOTA_CLARA[k] - c) + S.oscuras * (MOTA_OSCURA[k] - c)) * S.escala, 0, 255));
      const [lb, ab, bb] = lab(base);
      const sigma = (tecla || l >= 75 ? 1.36 : l >= 34 ? 2.95 : sombra ? 4.91 : 4.55) * 1.5 * (!oscuro && l < 34 && compensa ? 0.83 : 1);
      // En papel muy claro las motas de luz se recortan contra el blanco y la fuerza medida baja:
      // el color acompaña para que la razón croma/luz no pase de 0.40 (la pista de FOTO/VIDEO).
      const croma = sigma * (sombra || l >= 88 ? 0.28 : 0.30);
      const lut = new Uint8ClampedArray((2 * amplitud + 1) * anchoLut ** 2 * 4);
      let i = 0;
      for (let dl = -amplitud; dl <= amplitud; dl++) {
        for (let da = -tinte; da <= tinte; da++) {
          for (let db = -tinte; db <= tinte; db++) {
            const z = dl / paso;
            // En tierra oscura la tinta negra se satura antes que la clara.
            // Una caída suave en la cola clara conserva la simetría en ese extremo.
            const luz = sombra ? z - 0.29 * Math.max(0, z - 1.25) - 0.035 : z;
            // Acota las motas claras para preservar el contraste de la tinta suave.
            const objetivo = tierraOscura
              ? deLab(l + limita(12.1 * z, 0, 17), a, b)
              : deLab(limita(lb + sigma * luz, 0, 100), ab + da * croma, bb + db * croma);
            const delta = objetivo.map((v, k) => tierraOscura ? Math.max(0, v - color[k]) : v - color[k]);
            const alfa = Math.min(1, Math.ceil(255 * Math.max(...delta.map((d, k) => {
              const espacio = d < 0 ? color[k] : 255 - color[k];
              return espacio ? Math.abs(d) / (medio * espacio) : 0;
            }))) / 255);
            for (let k = 0; k < 3; k++) lut[i++] = alfa ? color[k] + delta[k] / (medio * alfa) : 0;
            lut[i++] = alfa * 255;
          }
        }
      }
      for (let px = 0; px < campo.length; px++) {
        const j = 4 * px, k = 4 * campo[px];
        img.data[j] = lut[k];
        img.data[j + 1] = lut[k + 1];
        img.data[j + 2] = lut[k + 2];
        img.data[j + 3] = lut[k + 3];
      }
      g.putImageData(img, 0, 0);
      return new Promise(resolve => cv.toBlob(resolve));
    }
    let actual = '', vuelta = 0, urls = [];
    function pedir() {
      const estilo = getComputedStyle(body);
      const valores = tintas.map(tinta => estilo.getPropertyValue('--si-' + fuente(tinta)).trim());
      const oscuro = body.dataset.tema === 'oscuro';
      const firma = [oscuro, ...valores].join('|');
      if (body.dataset.piel !== 'interfaz' || firma === actual) return;
      actual = firma;
      const mia = ++vuelta;
      body.classList.remove('si-grano-piezas');
      const pausa = () => new Promise(resolve => {
        if (window.requestIdleCallback) requestIdleCallback(resolve, { timeout: 100 });
        else setTimeout(resolve, 16);
      });
      (async () => {
        const clave = i => valores[i] + (tintas[i] === 'banda-tecla' ? '|tecla' : SOLAS.has(tintas[i]) ? '|sola' : '');
        const preparadas = new Map();
        for (const k of new Set(tintas.map((t, i) => clave(i)))) {
          const [valor, regimen] = k.split('|');
          await pausa();
          if (mia !== vuelta || body.dataset.piel !== 'interfaz') return;
          preparadas.set(k, hornear(Array.from(horno.rgba(valor)).slice(0, 3), oscuro, regimen));
        }
        await Promise.all([...preparadas].map(async ([valor, promesa]) => {
          preparadas.set(valor, await promesa);
        }));
        if (mia !== vuelta || body.dataset.piel !== 'interfaz') return;
        const nuevas = new Map([...preparadas].filter(([, blob]) => blob).map(([c, blob]) => [c, URL.createObjectURL(blob)]));
        tintas.forEach((tinta, i) => {
          const url = nuevas.get(clave(i));
          body.style.setProperty('--si-g-' + tinta, url ? 'url("' + url + '")' : 'none');
          const patron = $('si-grano-' + tinta);
          if (patron && url) patron.setAttribute('href', url);
        });
        const anteriores = urls;
        urls = [...nuevas.values()];
        body.classList.add('si-grano-piezas');
        requestAnimationFrame(() => anteriores.forEach(url => URL.revokeObjectURL(url)));
      })();
    }
    new MutationObserver(() => {
      if (body.dataset.piel !== 'interfaz') {
        ++vuelta;
        actual = '';
      } else pedir();
    }).observe(body, { attributes: true, attributeFilter: ['data-tema', 'data-paleta', 'data-piel'] });
    return { pedir };
  })();

  // ── Aro del visor: 7 px de canto, radios 22 / 15 ────────────────────────────
  // El aro se prolonga por debajo de la curva visible de #display. El lienzo conserva sus píxeles.
  (() => {
    const display = $('display'), osd = $('osd');
    const cv = el('canvas', { id: 'siMarcoVisor', 'aria-hidden': 'true' });
    cv.hidden = true;
    document.body.appendChild(cv);
    let tesela;
    const cargaTesela = url => {
      if (!url) return null;
      if (tesela?.getAttribute('src') === url) return tesela;
      tesela = new Image();
      tesela.onload = pedirPintar;
      tesela.src = url;
      return tesela;
    };
    const sdBox = (ax, ay, hw, hh, rad) => {
      const px = ax - (hw - rad), py = ay - (hh - rad);
      return Math.hypot(Math.max(px, 0), Math.max(py, 0)) + Math.min(Math.max(px, py), 0) - rad;
    };
    let clave = '', raf = 0;
    function pintar() {
      raf = 0;
      if (!display || body.dataset.piel !== 'interfaz' || body.dataset.tab !== 'cam') { cv.hidden = true; clave = ''; return; }
      const r = display.getBoundingClientRect();
      if (r.width < 40 || r.height < 40 || getComputedStyle(display).display === 'none') { cv.hidden = true; clave = ''; return; }
      const cs = getComputedStyle(body);
      const T = parseFloat(cs.getPropertyValue('--si-aro'));
      const Rext = parseFloat(cs.getPropertyValue('--si-r-puerta'));
      const Rin = Rext - T;
      const M = T + 2;
      const bx = r.left - M, by = r.top - M, bw = r.width + 2 * M, bh = r.height + 2 * M;
      const s = horno.densidad();
      const W = Math.max(1, Math.round(bw * s)), H = Math.max(1, Math.round(bh * s));
      const tema = body.dataset.tema === 'oscuro' ? 'oscuro' : 'claro';
      const paleta = body.dataset.paleta || 'olivo';
      const granoOn = body.dataset.grano !== 'no';
      const op = parseFloat(cs.getPropertyValue('--si-grano-op')) * (parseFloat(cs.getPropertyValue('--si-grano-factor')) || 1);
      const glass = osd.getBoundingClientRect();
      const recorte = [r.top - glass.top, glass.right - r.right, glass.bottom - r.bottom, r.left - glass.left]
        .map(v => Math.max(0, v) + 'px');
      const tinta = body.classList.contains('si-grano-piezas') && cs.getPropertyValue('--si-g-banda-tecla').split('"')[1];
      const tile = granoOn ? cargaTesela(tinta) : null;
      const tileOk = !!(tile && tile.complete && tile.naturalWidth);
      const azulOk = horno.estado().azul ? 1 : 0;
      const firma = [W, H, s, bx, by, bw, bh, Rext, T, tema, paleta, op, granoOn, tinta, tileOk, azulOk, ...recorte].join('|');
      cv.hidden = false;
      if (firma === clave) return;
      clave = firma;
      for (const [i, lado] of ['arriba', 'derecha', 'abajo', 'izquierda'].entries()) {
        body.style.setProperty('--si-visor-' + lado, recorte[i]);
      }
      cv.style.left = bx + 'px'; cv.style.top = by + 'px'; cv.style.width = bw + 'px'; cv.style.height = bh + 'px';
      if (cv.width !== W) cv.width = W;
      if (cv.height !== H) cv.height = H;
      const g = cv.getContext('2d');
      const img = g.createImageData(W, H), d = img.data;
      const bezel = horno.rgba(cs.getPropertyValue('--si-banda-tecla').trim());
      const sx = W / bw, sy = H / bh;
      const halfW = r.width / 2, halfH = r.height / 2;
      const cornerBand = Math.ceil((M + Rin + 2) * sx);
      const stripX = Math.ceil((M + 3) * sx), stripY = Math.ceil((M + 3) * sy);
      const cornerY = Math.ceil((M + Rin + 2) * sy);
      const pintaPx = (x, y) => {
        const ax = Math.abs((x + 0.5) / sx - bw / 2);
        const ay = Math.abs((y + 0.5) / sy - bh / 2);
        // El borde de la foto se antialiasa sobre 2 px de material opaco.
        if (sdBox(ax, ay, halfW, halfH, Rin) < -2) return;
        const exterior = sdBox(ax, ay, halfW + T, halfH + T, Rext);
        if (exterior >= 1.6) return;
        const a = horno.punto(exterior, horno.umbral(x, y));
        const i = (y * W + x) * 4;
        d[i] = bezel[0]; d[i + 1] = bezel[1]; d[i + 2] = bezel[2];
        d[i + 3] = Math.round(255 * a);
      };
      for (let y = 0; y < H; y++) {
        if (y < stripY || y >= H - stripY) {
          for (let x = 0; x < W; x++) pintaPx(x, y);
        } else {
          const banda = y < cornerY || y >= H - cornerY ? cornerBand : stripX;
          for (let x = 0; x < Math.min(banda, W); x++) pintaPx(x, y);
          for (let x = Math.max(banda, W - banda); x < W; x++) pintaPx(x, y);
        }
      }
      g.putImageData(img, 0, 0);
      // Grano del tema anclado a (0, 0) de la ventana, SOLO sobre los píxeles del marco (source-atop: 0 % sobre la foto)
      if (tileOk && granoOn) {
        g.save();
        g.globalCompositeOperation = 'source-atop';
        g.globalAlpha = op;
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        const pat = g.createPattern(tile, 'repeat');
        if (pat) {
          const mat = new DOMMatrix();
          mat.translateSelf(-bx * sx, -by * sy);
          mat.scaleSelf(256 * sx / tile.naturalWidth, 256 * sy / tile.naturalHeight);
          pat.setTransform(mat);
          g.fillStyle = pat;
          g.fillRect(0, 0, W, H);
        }
        g.restore();
      }
    }
    const pedirPintar = () => { if (!raf) raf = requestAnimationFrame(pintar); };
    horno.cargaAzul.then(pedirPintar);
    if (display && typeof ResizeObserver !== 'undefined') new ResizeObserver(pedirPintar).observe(display);
    // (v173: acostado, una bandeja abierta corre la imagen sin cambiarle el tamaño: el aro la sigue con el cristal)
    if (osd && typeof ResizeObserver !== 'undefined') new ResizeObserver(pedirPintar).observe(osd);
    new MutationObserver(pedirPintar).observe(body, { attributes: true, attributeFilter: ['data-piel', 'data-tab', 'data-tema', 'data-paleta', 'data-grano', 'data-grano-nivel', 'class'] });
    if (display) new MutationObserver(pedirPintar).observe(display, { attributes: true, attributeFilter: ['style', 'width', 'height'] });
    addEventListener('resize', pedirPintar);
    addEventListener('flip:bordes', pedirPintar);
    pedirPintar();
  })();

  // ── Apariencia: piel, tema y grano, juntos al pie del lanzador ──────────────
  // (textos v137: las cuatro con una sola lógica —cada ficha dice lo que está puesto y un toque lo cambia— y
  //  sin el rótulo «APARIENCIA»: las fichas se leen solas; el grupo conserva su nombre para el lector de pantalla)
  const personal = el('div', { class: 'si-personal', role: 'group', 'aria-label': 'Apariencia' });
  const pielKey = el('button', { type: 'button', id: 'flipPiel', class: 'hw hw-keycap' });
  personal.appendChild(pielKey);
  // La paleta de esta piel: cuatro juegos de color sobre la misma estructura (silueta.css,
  // body[data-paleta]). La tecla dice cuál está puesta y pasa a la siguiente; los cantos se rehornean
  // solos, como al cambiar de tema. En la piel OBJETO no sale: allí no hay paletas.
  const PALETAS = ['olivo', 'barro', 'petroleo', 'anil'], ROTULOS = { olivo: 'OLIVO', barro: 'BARRO', petroleo: 'PETRÓLEO', anil: 'AÑIL' }, PALETA_KEY = 'flip.paleta';
  const paletaKey = el('button', { type: 'button', id: 'flipPaleta', class: 'hw hw-keycap' });
  personal.appendChild(paletaKey);
  function setPaleta(value) {
    const paleta = PALETAS.includes(value) ? value : PALETAS[0];
    body.dataset.paleta = paleta;
    try { localStorage.setItem(PALETA_KEY, paleta); } catch (_) {}
    paletaKey.textContent = 'PALETA ' + ROTULOS[paleta];
    paletaKey.setAttribute('aria-label', 'Paleta: ' + ROTULOS[paleta].toLowerCase() + '. Toca para cambiarla');
    return paleta;
  }
  paletaKey.addEventListener('click', () => setPaleta(PALETAS[(PALETAS.indexOf(body.dataset.paleta) + 1) % PALETAS.length]));
  { let guardada = ''; try { guardada = localStorage.getItem(PALETA_KEY) || ''; } catch (_) {} setPaleta(guardada); }
  for (const id of ['rolloTema', 'rolloGrano']) { const key = $(id); if (key) personal.appendChild(key); }
  launcher.appendChild(personal);

  function setPiel(value) {
    const piel = value === 'objeto' ? 'objeto' : 'interfaz';
    body.dataset.piel = piel;
    try { localStorage.setItem(KEY, piel); } catch (_) {}
    // La ficha dice la piel puesta; un toque pasa a la otra (textos v137: antes decía a cuál se cambiaba).
    pielKey.textContent = piel === 'interfaz' ? 'PIEL INTERFAZ' : 'PIEL OBJETO';
    pielKey.setAttribute('aria-label', 'Piel: ' + piel + '. Toca para cambiarla');
    paletaKey.style.display = piel === 'interfaz' ? '' : 'none';
    // Las teclas de variante: en la banda (OBJETO) o dentro del cajón (INTERFAZ).
    if (piel === 'interfaz') cajon.querySelector('.si-cajon-variantes').appendChild(variants);
    else { hueco.after(variants); abrir(false); }
    pintarBanda();
    shell.measureDeck();
    requestAnimationFrame(() => { shell.measureDeck(); dispatchEvent(new Event('resize')); if (window.flipGrano) flipGrano.paint(); });
    if (piel === 'interfaz') horno.pedir();
  }
  pielKey.addEventListener('click', () => setPiel(body.dataset.piel === 'interfaz' ? 'objeto' : 'interfaz'));
  let piel = 'interfaz';
  try { if (localStorage.getItem(KEY) === 'objeto') piel = 'objeto'; } catch (_) {}
  setPiel(piel);
  granoPiezas.pedir();
  window.flipPiel = { set: setPiel, get: () => body.dataset.piel, paleta: value => (value === undefined ? body.dataset.paleta : setPaleta(value)), paletas: PALETAS.slice(), wink: guinar, drawer: abrir, dizzy: marear, bordes: horno.estado };
})();
