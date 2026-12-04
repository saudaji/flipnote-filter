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
  const capas = [[8.8, 9.6], [4.4, 4.8], [0, 0]].map(([x, y]) => `<path transform="translate(${x} ${y})" d="${CUERPO}"/>`).join('');
  shutter.insertAdjacentHTML('beforeend', `
    <svg class="silueta" viewBox="0 0 88 84" aria-hidden="true">
      <image class="horneada" x="-4" y="-4" width="96" height="92" preserveAspectRatio="none"/>
      <g transform="translate(-2.0139528 -5.7885711) scale(1.2463874)">
        <g fill="none" stroke="var(--flip-borde-disparador, none)" stroke-width="1.043" stroke-linejoin="round">${capas}</g>
        <g fill="var(--flip-acento, #3D5FE6)">${capas}</g>
        <g class="cara">
          <path d="M13 35Q20 27 29 32Q33 35 30 38Q28 40 25 38Q21 35 17 39Q13 40 13 35Z" fill="var(--flip-tinta-acento, #FFF3DF)"/>
          <path class="cerrado" transform="translate(65.5 -1) scale(-1 1)" d="M13 35Q20 27 29 32Q33 35 30 38Q28 40 25 38Q21 35 17 39Q13 40 13 35Z" fill="var(--flip-tinta-acento, #FFF3DF)"/>
          <g class="ojo"><circle cx="43" cy="34" r="8" fill="var(--flip-tinta-acento, #FFF3DF)"/><g class="mira"><circle class="pupila" cx="43" cy="34" r="4.3" fill="var(--flip-acento, #3D5FE6)"/></g></g>
        </g>
      </g>
      <rect class="parar" x="37.64" y="35.64" width="12.72" height="12.72" rx="1.7" fill="var(--flip-tinta-acento, #FFF3DF)"/>
    </svg>`);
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

  // El grano de esta piel va encima de cada barra: el cajón y la botonera de los demás modos son
  // barras que la piel OBJETO no cuenta (allí el grano les llega de la carcasa de fondo).
  // La consola de perillas también: sin su capa quedaba lisa en medio de una pantalla con grano.
  for (const host of [cajon, $('modeDeck'), $('palettes')]) if (host && !host.querySelector(':scope > .grano')) host.appendChild(el('i', { class: 'grano', 'aria-hidden': 'true' }));
  // La galería de looks de CLON (la hace clon.js al usarla por primera vez) también es una hoja con su
  // grano; y su capa de PASAR/RECIBIR, que la tapa, lleva el suyo (por debajo del QR: silueta.css).
  const granoColor = () => {
    const gc = $('gesColor');
    if (!gc) return;
    let l = gc.querySelector(':scope > .grano');
    if (!l) { l = el('i', { class: 'grano', 'aria-hidden': 'true' }); gc.appendChild(l); }
    l.hidden = body.dataset.piel !== 'interfaz';
  };
  const granoGaleria = () => {
    const g = body.dataset.piel === 'interfaz' && $('clonGaleria');
    if (g) for (const host of [g, g.querySelector('#clonCapa')]) if (host && !host.querySelector(':scope > .grano')) host.appendChild(el('i', { class: 'grano', 'aria-hidden': 'true' }));
    granoColor();
  };
  new MutationObserver(granoGaleria).observe(body, { attributes: true, attributeFilter: ['class', 'data-piel'] });
  requestAnimationFrame(granoColor);

  // ── El grano: tamaño constante en px CSS (256 × 256 px CSS en todas las densidades) ──
  // La tesela (208 × 208) se pinta a 256 px CSS con escalado suave: su FWHM (1.5–1.9 px CSS) no
  // cambia entre densidad 1, 2, 2.625 y 3.
  document.documentElement.style.setProperty('--si-grano-tam', '256px');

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
      ['banda-tecla-8', '--si-banda-tecla', 8, 'r'], ['acento-8', '--si-acento', 8, 'r'],
      ['hoja', '--si-banda', 26, 'h'], ['hoja-clara', '--si-fondo', 26, 'h'], ['marco-mini', '--si-banda', 12, 'm'],
      ['marco-strip', '--si-banda-tecla', 6, 'm'], ['marco-strip-on', '--si-acento', 6, 'm'],
      ['marco-paleta', '--si-banda', 8, 'm'], ['marco-paleta-on', '--si-acento', 8, 'm'],
      ['mascota', null, 0, 'mascota'],                              // el cuerpo del disparador, con el mismo canto limpio
    ];
    // El canto mide en px CSS: el corte de cada radio (R + 2 de margen para la caída que sale de la pieza).
    const CORTES = { 22: 24, 16: 18, 12: 14, 8: 10, 6: 8, h26: 28 };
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
    const rgba = css => { const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillStyle = css; g.fillRect(0, 0, 1, 1); return g.getImageData(0, 0, 1, 1).data; };
    // Una textura de nueve cortes. Se hornea a la densidad de la pantalla: un punto de la textura es un
    // punto físico (el corte se redondea a puntos enteros y la escala sale de ahí). La forma tiene su
    // contorno a 2 px CSS del borde de la textura (lo que sale con border-image-outset).
    function hornear(color, rCss, forma, sl, E) {
      const [cr, cg, cb, ca] = color, k = ca / 255, s = sl / ((forma === 'h' ? 26 : rCss) + 2);
      const out = 2 * s, R = rCss * s;
      const W = 2 * sl + E, H = forma === 'h' ? sl + E : W;
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const g = cv.getContext('2d'), img = g.createImageData(W, H), d = img.data;
      const bx = W / 2 - out, by = H / 2 - out;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const px = Math.abs(x + 0.5 - W / 2) - (bx - R);
          const py = forma === 'h' ? (out + R) - (y + 0.5) : Math.abs(y + 0.5 - H / 2) - (by - R);
          let sdf = Math.hypot(Math.max(px, 0), Math.max(py, 0)) + Math.min(Math.max(px, py), 0) - R;   // < 0 dentro
          if (forma === 'm') sdf = -sdf;                                                                // el marco pinta lo de fuera del hueco
          const i = (y * W + x) * 4;
          d[i] = cr; d[i + 1] = cg; d[i + 2] = cb; d[i + 3] = Math.round(255 * k * punto(sdf / s, umbral(x, y)));
        }
      }
      g.putImageData(img, 0, 0);
      return cv;
    }
    // La mascota (el disparador): mismo lenguaje de canto limpio que todas las demás piezas, sin rocío
    // de tinta ni aureola. El verde de flip no cambia.
    const MARGEN = 4;                                               // px CSS de aire para el canto limpio
    function hornearMascota(s, verde) {
      const W = Math.round((88 + 2 * MARGEN) * s), H = Math.round((84 + 2 * MARGEN) * s);
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const g = cv.getContext('2d', { willReadFrequently: true });
      g.setTransform(s, 0, 0, s, MARGEN * s, MARGEN * s);
      g.translate(-2.0139528, -5.7885711); g.scale(1.2463874, 1.2463874);
      const cuerpo = new Path2D(CUERPO);
      g.fillStyle = '#000';
      for (const [x, y] of [[8.8, 9.6], [4.4, 4.8], [0, 0]]) { g.save(); g.translate(x, y); g.fill(cuerpo); g.restore(); }
      const img = g.getImageData(0, 0, W, H), d = img.data, dentro = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) dentro[i] = d[i * 4 + 3] >= 128 ? 1 : 0;
      const R2 = Math.SQRT2, distancia = clase => {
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
      const aDentro = distancia(1), aFuera = distancia(0);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, q = (dentro[i] ? -(aFuera[i] - 0.5) : aDentro[i] - 0.5) / s;
        const a = punto(q, umbral(x, y));
        if (a > 0.004) { d[i * 4] = verde[0]; d[i * 4 + 1] = verde[1]; d[i * 4 + 2] = verde[2]; d[i * 4 + 3] = Math.round(255 * a); } else d[i * 4 + 3] = 0;
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.putImageData(img, 0, 0);
      return cv;
    }
    // Se espera a un rato libre del hilo principal (o, como mucho, 150 ms); si en ese rato queda tiempo, se
    // hornea más de una textura seguida.
    let libre = null;
    const pausa = () => (libre && libre.timeRemaining() > 6 ? Promise.resolve() : new Promise(res => (window.requestIdleCallback ? requestIdleCallback(d => { libre = d; res(); }, { timeout: 150 }) : setTimeout(() => { libre = null; res(); }, 16))));
    const densidad = () => Math.min(4, Math.max(1, window.devicePixelRatio || 1));
    async function todas() {
      const mia = vuelta, t0 = performance.now();
      await cargaAzul;
      if (mia !== vuelta) return;
      const s = densidad(), E = Math.round(E_CSS * s);
      const cortes = Object.fromEntries(Object.entries(CORTES).map(([r, c]) => [r, Math.round(c * s)]));
      const codificando = [];
      let trabajo = 0;
      for (const [nombre, variable, r, forma] of PIEZAS) {
        await pausa();                                                // en ratos libres: ningún cuadro espera
        if (mia !== vuelta || body.dataset.piel !== 'interfaz') return;
        const t = performance.now();
        const color = (de, prop) => rgba(getComputedStyle(de).getPropertyValue(prop).trim() || '#000');
        const cv = forma === 'mascota' ? hornearMascota(s, color(shutter, '--flip-acento')) : hornear(color(body, variable), r, forma, cortes[forma === 'h' ? 'h26' : r], E);
        trabajo += performance.now() - t;
        // La codificación del navegador puede esperar más que el dibujo. Ya puede ir horneándose la siguiente.
        codificando.push(new Promise(resolve => cv.toBlob(blob => resolve({ nombre, forma, blob }), 'image/png')));
      }
      const piezas = await Promise.all(codificando);
      if (mia !== vuelta || body.dataset.piel !== 'interfaz') return;
      const nuevas = [], props = [];
      let mascota = '';
      for (const { nombre, forma, blob } of piezas) {
        if (!blob) continue;
        const url = URL.createObjectURL(blob);
        nuevas.push(url);
        if (forma === 'mascota') mascota = url; else props.push(['--si-f-' + nombre, 'url("' + url + '")']);
      }
      // Todas a la vez: ninguna pieza se queda con la textura del tema de antes.
      const root = document.documentElement.style;
      for (const [k, v] of props) root.setProperty(k, v);
      for (const [r, c] of Object.entries(cortes)) root.setProperty('--si-sl-' + r, String(c));
      const horneada = shutter.querySelector('.silueta .horneada');
      if (horneada && mascota) horneada.setAttribute('href', mascota);
      escala = s; horneadas = props.length + (mascota ? 1 : 0); ms = Math.round(trabajo);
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
    return { pedir, estado: () => ({ listo: body.classList.contains('si-bordes-listos'), escala, texturas: horneadas, vivas: urls.length, ms, azul: !!azul, piezas: PIEZAS.map(p => p[0]) }), cargaAzul, umbral, punto, rgba, densidad };
  })();

  // ── Contorno del visor (Ticket 36B · Paso 3): Variantes 1 (R2 $DANGO) y 2 (R1 $MIKAN) ──
  // Interruptor temporal ?contorno=1 | ?contorno=2 guardado en localStorage ('flip.contorno').
  // Nunca grano sobre #display; nunca filter, mask ni clip-path sobre el lienzo de la imagen.
  const CONTORNO_KEY = 'flip.contorno';
  {
    let c = '1';
    try {
      const q = new URLSearchParams(location.search).get('contorno');
      if (q === '1' || q === '2') { c = q; localStorage.setItem(CONTORNO_KEY, q); }
      else { const g = localStorage.getItem(CONTORNO_KEY); if (g === '1' || g === '2') c = g; }
    } catch (_) {}
    body.dataset.contorno = c;
  }
  const marcoVisor = (() => {
    const display = $('display');
    const cv = el('canvas', { id: 'siMarcoVisor', 'aria-hidden': 'true' });
    cv.hidden = true;
    document.body.appendChild(cv);
    const teselas = { claro: null, oscuro: null };
    const cargaTesela = modo => {
      if (teselas[modo]) return teselas[modo];
      const img = new Image();
      img.onload = () => { if (body.dataset.piel === 'interfaz') pedirPintar(); };
      img.src = modo === 'oscuro' ? './brand/silueta/grano-oscuro.webp' : './brand/silueta/grano.webp';
      teselas[modo] = img;
      return img;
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
      const v2 = body.dataset.contorno === '2';
      const T = v2 ? 7 : 0, PAD = 2, M = T + PAD;
      const bx = r.left - M, by = r.top - M, bw = r.width + 2 * M, bh = r.height + 2 * M;
      const s = horno.densidad();
      const W = Math.max(1, Math.round(bw * s)), H = Math.max(1, Math.round(bh * s));
      const tema = body.dataset.tema === 'oscuro' ? 'oscuro' : 'claro';
      const paleta = body.dataset.paleta || 'olivo';
      const granoOn = body.dataset.grano !== 'no';
      const nivel = body.dataset.granoNivel || 'medio';
      const tile = granoOn ? cargaTesela(tema) : null;
      const tileOk = !!(tile && tile.complete && tile.naturalWidth);
      const azulOk = horno.estado().azul ? 1 : 0;
      const edgeL = r.left > 2 ? 1 : 0, edgeR = (window.innerWidth - r.right) > 2 ? 1 : 0;
      const firma = [W, H, Math.round(bx * 2), Math.round(by * 2), v2 ? 2 : 1, tema, paleta, granoOn ? 1 : 0, nivel, tileOk ? 1 : 0, azulOk, edgeL, edgeR].join('|');
      cv.hidden = false;
      cv.style.left = bx + 'px'; cv.style.top = by + 'px'; cv.style.width = bw + 'px'; cv.style.height = bh + 'px';
      if (firma === clave) return;
      clave = firma;
      if (cv.width !== W) cv.width = W;
      if (cv.height !== H) cv.height = H;
      const g = cv.getContext('2d');
      const img = g.createImageData(W, H), d = img.data;
      const cs = getComputedStyle(body);
      const earth = horno.rgba(cs.getPropertyValue('--si-visor-fondo').trim() || '#EEE8D8');
      const bezel = v2 ? horno.rgba(cs.getPropertyValue('--si-tecla').trim() || '#D9D1BC') : null;
      const cx = W / 2, cy = H / 2, halfW = (r.width / 2) * s, halfH = (r.height / 2) * s;
      const umbral = horno.umbral, punto = horno.punto;
      if (!v2) {
        // Variante 1 (R2 $DANGO): R = 18 px CSS, tierra con grano entra limpiamente por las 4 esquinas y bordes
        const R = 18 * s;
        const shiftH = 1.0 * s, shiftW = (edgeL && edgeR ? 1.0 : 0) * s;
        const hw = halfW - shiftW, hh = halfH - shiftH;
        const cornerBand = Math.min(Math.ceil((M + 18 + 3) * s), Math.ceil(Math.min(W, H) / 2));
        const stripBand = Math.min(Math.ceil((M + 3) * s), cornerBand);
        const pintaPx = (x, y) => {
          const ax = Math.abs(x + 0.5 - cx), ay = Math.abs(y + 0.5 - cy);
          const sdf = sdBox(ax, ay, hw, hh, R);
          if (sdf <= -1.6 * s) return;
          const a = punto(-sdf / s, umbral(x, y));
          if (a <= 0.002) return;
          const i = (y * W + x) * 4;
          d[i] = earth[0]; d[i + 1] = earth[1]; d[i + 2] = earth[2]; d[i + 3] = Math.round(255 * a);
        };
        for (let y = 0; y < H; y++) {
          const enTiraY = y < stripBand || y >= H - stripBand;
          const enEsqY = y < cornerBand || y >= H - cornerBand;
          if (enTiraY) { for (let x = 0; x < W; x++) pintaPx(x, y); }
          else if (enEsqY) {
            for (let x = 0; x < cornerBand; x++) pintaPx(x, y);
            for (let x = Math.max(cornerBand, W - cornerBand); x < W; x++) pintaPx(x, y);
          } else {
            for (let x = 0; x < stripBand; x++) pintaPx(x, y);
            for (let x = Math.max(stripBand, W - stripBand); x < W; x++) pintaPx(x, y);
          }
        }
      } else {
        // Variante 2 (R1 $MIKAN): aro concéntrico de 7 px, R_ext = 22 px, R_int = 15 px
        const Rin = 15 * s, Rext = 22 * s, hwExt = halfW + T * s, hhExt = halfH + T * s;
        const cornerBand = Math.min(Math.ceil((M + 15 + 3) * s), Math.ceil(Math.min(W, H) / 2));
        const stripBand = Math.min(Math.ceil((M + 3) * s), cornerBand);
        const pintaPx = (x, y) => {
          const ax = Math.abs(x + 0.5 - cx), ay = Math.abs(y + 0.5 - cy);
          const sdfIn = sdBox(ax, ay, halfW, halfH, Rin);
          if (sdfIn <= -1.6 * s) return;
          const sdfExt = sdBox(ax, ay, hwExt, hhExt, Rext);
          const enFoto = ax <= halfW && ay <= halfH;
          if (!enFoto && sdfExt >= 1.6 * s) return;
          const u = umbral(x, y);
          const aIn = punto(-sdfIn / s, u);
          if (aIn <= 0.002) return;
          const aExt = punto(sdfExt / s, u);
          const i = (y * W + x) * 4;
          if (enFoto) {
            // Sobre las esquinas de #display: tierra opaca detrás del borde suave exterior del aro (0 % fuga)
            const k = aExt;
            d[i] = Math.round(earth[0] * (1 - k) + bezel[0] * k);
            d[i + 1] = Math.round(earth[1] * (1 - k) + bezel[1] * k);
            d[i + 2] = Math.round(earth[2] * (1 - k) + bezel[2] * k);
            d[i + 3] = Math.round(255 * aIn);
          } else {
            const a = aIn * aExt;
            if (a <= 0.002) return;
            d[i] = bezel[0]; d[i + 1] = bezel[1]; d[i + 2] = bezel[2]; d[i + 3] = Math.round(255 * a);
          }
        };
        for (let y = 0; y < H; y++) {
          const enTiraY = y < stripBand || y >= H - stripBand;
          const enEsqY = y < cornerBand || y >= H - cornerBand;
          if (enTiraY) { for (let x = 0; x < W; x++) pintaPx(x, y); }
          else if (enEsqY) {
            for (let x = 0; x < cornerBand; x++) pintaPx(x, y);
            for (let x = Math.max(cornerBand, W - cornerBand); x < W; x++) pintaPx(x, y);
          } else {
            for (let x = 0; x < stripBand; x++) pintaPx(x, y);
            for (let x = Math.max(stripBand, W - stripBand); x < W; x++) pintaPx(x, y);
          }
        }
      }
      g.putImageData(img, 0, 0);
      // Grano del tema anclado a (0, 0) de la ventana, SOLO sobre los píxeles del marco (source-atop: 0 % sobre la foto)
      if (tileOk && granoOn) {
        const op = parseFloat(cs.getPropertyValue('--si-grano-op')) || 0.67;
        g.save();
        g.globalCompositeOperation = 'source-atop';
        g.globalAlpha = op;
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        const pat = g.createPattern(tile, 'repeat');
        if (pat) {
          const scaleTile = (256 * s) / tile.naturalWidth;
          const mat = new DOMMatrix();
          mat.translateSelf(-bx * s, -by * s);
          mat.scaleSelf(scaleTile, scaleTile);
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
    new MutationObserver(pedirPintar).observe(body, { attributes: true, attributeFilter: ['data-piel', 'data-tab', 'data-tema', 'data-paleta', 'data-grano', 'data-grano-nivel', 'data-contorno', 'class'] });
    if (display) new MutationObserver(pedirPintar).observe(display, { attributes: true, attributeFilter: ['style', 'width', 'height'] });
    addEventListener('resize', pedirPintar);
    addEventListener('flip:bordes', pedirPintar);
    return { pintar: pedirPintar };
  })();
  function setContorno(v) {
    const c = String(v) === '2' ? '2' : '1';
    body.dataset.contorno = c;
    try { localStorage.setItem(CONTORNO_KEY, c); } catch (_) {}
    if (shell.measureDeck) shell.measureDeck();
    if (typeof window.relayout === 'function') { try { window.relayout(); } catch (_) {} }
    requestAnimationFrame(() => {
      if (shell.measureDeck) shell.measureDeck();
      if (typeof window.relayout === 'function') { try { window.relayout(); } catch (_) {} }
      dispatchEvent(new Event('resize'));
      marcoVisor.pintar();
    });
    return c;
  }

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
  window.flipPiel = { set: setPiel, get: () => body.dataset.piel, paleta: value => (value === undefined ? body.dataset.paleta : setPaleta(value)), paletas: PALETAS.slice(), contorno: value => (value === undefined ? body.dataset.contorno : setContorno(value)), wink: guinar, drawer: abrir, dizzy: marear, bordes: horno.estado };
})();
