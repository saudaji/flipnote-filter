// (compartir a FLIP desde otra app: recibe la imagen y abre CLON con ella; ver sw-compartir.js)
importScripts('./sw-compartir.js', './guia.js');
const CACHE = 'flipnote-filter-v180-beta';
const ASSETS = [
  './guia.js', './primera-vez.js', './sesion.js', './dream.js', ...self.flipInventario.archivos,
  './index.html', './manifest.json', './icon-192.png', './icon-512.png', './frame-runtime.js', './stamp.js', './optical-scope.js', './press.js',
  './night-vision.js', './auto03.js', './vfd.js', './caskia.js', './ascii.js', './flow.js', './glitch.js', './sono.js', './sensor.js', './silhouette.js', './silhouette-worker.js', './shell.css', './shell.js', './silueta.css', './silueta.js', './confeti.css', './directo.css', './confeti.js', './apariencia.js', './lentes.js', './penumbra.js', './escucha.js', './consola.js', './reaccion.js', './clon.js', './carrete.js', './qr.js', './matriz.js', './tesela.js', './chispa.js', './brasa.js', './cuarto.js', './gusano.js', './espectro.js', './comic.js',
  './body/look-MATRIZ.webp', './body/look-TESELA.webp', './body/look-CHISPA.webp', './body/look-BRASA.webp', './body/look-GUSANO.webp', './body/look-ESPECTRO.webp', './body/look-COMIC.webp', './body/look-COMIC-GRABADO.webp', './body/look-COMIC-FOTOCOPIA.webp', './body/look-COMIC-SERIGRAFIA.webp', './body/look-COMIC-ECLIPSE.webp', './body/look-COMIC-BOCETO.webp', './body/look-CLON.webp', './body/look-ESCANER.webp', './referencias.js', './sw-compartir.js', './pinceles.js', './trazo.js', './identidad-capa.js', './tejido.js', './gif.js', './pixelart.js', './etiqueta.js', './escaner.js', './texturas.js', './estampilla.js', './papel.js', './film-optica.js', './film-acutancia.js', './film-polvo.js', './film-cuerpo.js', './captura.js', './obturador.js', './film-manual.js', './clon-film.js', './mudanza.js', './film-lut.js', './film-archivos.js', './laboratorio.js', './capas-mudanza.js', './estudio-tacto.js', './tipos.js', './tipos/anybody.json', './tipos/bodoni-moda.json', './tipos/cormorant-garamond.json', './tipos/fraunces.json', './tipos/hanken-grotesk.json', './tipos/maquina.json', './tipos/newsreader.json', './tipos/saira.json', './tipos/shantell-sans.json', './tipos/sixtyfour.json', './tipos/grenze-gotisch.json', './tipos/pilowlava.json', './tipos/rubik-spray-paint.json', './tipos/trickster.json', './efectos.js', './graficos.js', './movimiento.js', './estudio2/index.html', './estudio2/estudio.css', './estudio2/entrada.js', './estudio2/dibujo.js', './estudio2/lienzo.js', './estudio2/ajustes.js', './estudio2/crudo.js', './estudio2/crudo-film.js', './crudo-sensor.js', './estudio2/foto-mandos.js', './estudio2/video-pista.js', './estudio2/mesa.js', './estudio2/mesa.css', './estudio2/bandeja.js', './estudio2/pincel.js', './estudio2/revelado.js', './estudio2/camaras.js', './estudio2/filtros.js', './estudio2/filtros.css', './estudio2/detras.js', './dsi.js', './estudio2/proyectos.js', './estudio2/carrete.js', './estudio2/colores.js', './estudio2/imanes.js', './estudio2/gestos.js', './estudio2/pila.js', './estudio2/riel.js', './estudio2/fichas.js', './estudio2/estampilla.js', './estudio2/banda.js', './estudio2/letras-capas.js', './estudio2/bordes-texto.js', './estudio2/texturas-estudio.js', './estudio2/salida-grande.js', './estudio2/video.js', './estudio2/banda.css', './estudio2/bandeja.css', './estudio2/confeti.css', './estudio2/piel/grano.png', './estudio2/apariencia.js', './estudio2/estudio.js', './estudio2/piel/logotipo.svg', './letras.js', './bitacora.js', './colores.js', './favoritos.js', './gestos.js', './film.js', './body/look-FILM-RETRATO400.webp', './body/look-FILM-CALIDO200.webp', './body/look-FILM-CINE500T.webp', './body/look-FILM-CALLE400.webp', './body/look-FILM-AMBAR160.webp', './body/look-FILM-CINE250D.webp', './body/look-FILM-OCASO400.webp', './body/look-FILM-VIVA50.webp', './body/look-FILM-REPORTAJE64.webp', './body/look-FILM-CRUZADO100.webp', './body/look-FILM-PLATA200.webp', './body/look-FILM-REVES200.webp', './body/look-FILM-PURPURA400.webp', './body/look-FILM-BNFINO100.webp', './body/look-FILM-BNCLASICO400.webp', './body/look-FILM-BNORTO80.webp', './body/look-FILM-BNNOCHE3200.webp', './face-worker.js', './body/look-CONSOLA.webp', './brand/silueta/grano.webp', './brand/silueta/grano-oscuro.webp', './archivo/aac.js', './archivo/audio.js', './archivo/camaras.js', './archivo/entrada.js', './archivo/estudio.js', './archivo/motor.js', './archivo/mp4.js', './archivo/render.js', './archivo/estudio.css', './brand/silueta/azul.png', './console.css', './console.js', './sono-estante.js', './sono-audio.js', './sono-aparatos.js', './sono-aparatos.css', './sono-casete.js', './sono-estereo.js', './sono-tocadiscos.js', './sono-muesca.js', './sono-computadora.js', './sono-mano.js', './sono-pieles.js', './sono-mesa.js',
  './feel.js', './mp4-flat.js', './light.js', './rest.js', './portal.js', './stage.js', './stage.css', './stage-out.html', './hands-worker.js',
  './pretext.js', './enochian.ttf', './fonts/Bloom-Regular.otf', './fonts/BNMonica.otf', './fonts/Fluidic-Regular.otf', './fonts/Canterbury.ttf',
  // Piezas de la carcasa y de la marca que la app usa (las demás de docs/body ya no se precargan).
  './body/bezel.webp', './body/candy-graphite-down.webp', './body/candy-graphite.webp', './body/candy-lilac-down.webp', './body/candy-lilac.webp',
  './body/candy-white-down.webp', './body/candy-white.webp', './body/console-key-down-on.webp', './body/console-key-down.webp',
  './body/console-key-on.webp', './body/console-key.webp', './body/console-nub.webp', './body/console-plate.webp', './body/console-scale.webp',
  './body/console-sel2.webp', './body/console-sel3.webp', './body/console-slide.webp', './body/dial-cream.webp', './body/grain.webp','./body/grano.webp', './body/grano-relieve.webp', 
  './body/jack.webp', './body/keycap-gray-down.webp', './body/keycap-gray.webp', './body/knob.webp', './body/lcd.webp', './body/look-AUTO03.webp',
  // (una muestra por variante, para la rejilla de variantes)
  './body/look-AUTO03-DAY.webp', './body/look-AUTO03-FLASH.webp', './body/look-AUTO03-NIGHT.webp', './body/look-BRASA-STD.webp',
  './body/look-CASKIA-E-INK.webp', './body/look-CASKIA-SEIKO.webp', './body/look-CASKIA-STD.webp', './body/look-CHISPA-LENTEJA.webp',
  './body/look-CHISPA-MAREA.webp', './body/look-CLON-NUEVO.webp', './body/look-CONSOLA-AUTOBUS.webp', './body/look-CONSOLA-AUTOCINEMA.webp',
  './body/look-CONSOLA-AZOTEA.webp', './body/look-CONSOLA-B128.webp', './body/look-CONSOLA-B32.webp', './body/look-CONSOLA-DORMITORIO.webp',
  './body/look-CONSOLA-ESCAPARATE.webp', './body/look-CONSOLA-NOCHE.webp', './body/look-CONSOLA-OFICINA.webp', './body/look-CONSOLA-PIXEL.webp',
  './body/look-CONSOLA-TAQUERIA.webp', './body/look-CONSOLA-TORRE.webp', './body/look-DLPHN-LGCY.webp', './body/look-DLPHN-STD.webp',
  './body/look-DSI-LGCY.webp', './body/look-DSI-STD.webp', './body/look-ESCANER-CONTINUA.webp', './body/look-ESCANER-PLANA.webp',
  './body/look-ESPECTRO-STD.webp', './body/look-GUSANO-STD.webp', './body/look-MATRIZ-AMBAR.webp', './body/look-MATRIZ-FOSFORO.webp',
  './body/look-MATRIZ-HIELO.webp', './body/look-OSCAM-STD.webp', './body/look-PRENSA-CMYK.webp', './body/look-PRENSA-DIARIO.webp',
  './body/look-PRENSA-ENGR.webp', './body/look-PRENSA-INK.webp', './body/look-PRENSA-ISSUE.webp', './body/look-PRENSA-MIA.webp',
  './body/look-PRENSA-RISO.webp', './body/look-TESELA-SILUETA.webp', './body/look-TESELA-TEJIDO.webp', './body/look-TESELA-TOTAL.webp',
  './body/look-VFD-CRT.webp', './body/look-VFD-DUST.webp', './body/look-VFD-NEON.webp', './body/look-VFD-REAC.webp',
  './body/look-VFD-STD.webp', './body/look-VFD-THRML.webp',
  './body/look-CASKIA.webp', './body/look-DLPHN.webp', './body/look-DSI.webp', './body/look-OSCAM.webp', './body/look-PRENSA.webp',
  './body/look-VFD.webp', './body/nub.webp', './body/shell-bottom.webp', './body/shell-foot.webp', './body/shell-mid.webp',
  './body/shell-top.webp', './body/tray.webp', './brand/fuentes/chivo.woff2', './brand/fuentes/doto.woff2', './brand/fuentes/plex.woff2',
  './telemetria.js', './brand/fuentes/letras.css', './brand/fuentes/archivo.woff2', './brand/fuentes/archivo-italica.woff2', './brand/fuentes/cinzel-700.woff2', './brand/fuentes/exo2-700.woff2',
  './brand/fuentes/pixelify.woff2', './brand/fuentes/plex-mono-400.woff2', './brand/fuentes/plex-mono-600.woff2', './brand/fuentes/fraunces.woff2', './brand/fuentes/fredoka.woff2',
  './brand/rollo-en-anil/activar.js', './brand/rollo-en-anil/app.css', './brand/rollo-en-anil/app/16.png', './brand/rollo-en-anil/app/32.png',
  './brand/rollo-en-anil/app/apple-touch-icon.png', './brand/rollo-en-anil/app/preloader.svg',
  // (any-*, maskable-* y monocromo-512 no se precargan —1 MB—: solo los lee el sistema al instalar, y ahí hay red)
  './brand/rollo-en-anil/arranque/guino.wav', './brand/rollo-en-anil/marca/horizontal-clara.svg',
  './brand/rollo-en-anil/marca/firma-fl-27.svg', 
  './brand/rollo-en-anil/materiales/bezel-oscuro.webp', './brand/rollo-en-anil/materiales/boton-anil-pulsado.webp',
  './brand/rollo-en-anil/materiales/boton-anil.webp', './brand/rollo-en-anil/materiales/boton-lima-pulsado.webp',
  './brand/rollo-en-anil/materiales/boton-lima.webp', './brand/rollo-en-anil/materiales/boton-mandarina-pulsado.webp',
  './brand/rollo-en-anil/materiales/boton-mandarina.webp', './brand/rollo-en-anil/materiales/boton-rec-pulsado.webp',
  './brand/rollo-en-anil/materiales/boton-rec.webp', './brand/rollo-en-anil/materiales/dial-humo.webp',
  './brand/rollo-en-anil/materiales/disparador-mascota-grabando.webp', './brand/rollo-en-anil/materiales/mascota-cuerpo.webp', './brand/rollo-en-anil/materiales/mascota-cuerpo-pulsado.webp', './brand/rollo-en-anil/materiales/mascota-ojo.webp', './brand/rollo-en-anil/materiales/mascota-pupila.webp', './brand/rollo-en-anil/materiales/mascota-pupila-video.webp', './brand/rollo-en-anil/materiales/mascota-ojo-cerrado.webp', './brand/rollo-en-anil/materiales/disparador-mascota-pulsado.webp', './brand/rollo-en-anil/materiales/disparador-mascota.webp',
  './brand/rollo-en-anil/materiales/disparador-mascota-video.webp',
  './brand/rollo-en-anil/materiales/lcd-oscuro.webp', './brand/rollo-en-anil/materiales/perfil-anil.webp',
  './brand/rollo-en-anil/materiales/perfil-pulsado.webp', './brand/rollo-en-anil/materiales/perfil.webp',
  './brand/rollo-en-anil/materiales/perilla-humo.webp', './brand/rollo-en-anil/materiales/perilla-marca.webp',
  './brand/rollo-en-anil/materiales/selector-anil-pulsado.webp', './brand/rollo-en-anil/materiales/selector-anil.webp',
  './brand/rollo-en-anil/materiales/shell-bottom-oscuro.webp', './brand/rollo-en-anil/materiales/shell-bottom.webp',
  './brand/rollo-en-anil/materiales/shell-foot-oscuro.webp', './brand/rollo-en-anil/materiales/shell-foot.webp',
  './brand/rollo-en-anil/materiales/shell-mid-oscuro.webp', './brand/rollo-en-anil/materiales/shell-mid.webp',
  './brand/rollo-en-anil/materiales/shell-top-oscuro.webp', './brand/rollo-en-anil/materiales/shell-top.webp',
  './brand/rollo-en-anil/materiales/tecla-anil-pulsada.webp', './brand/rollo-en-anil/materiales/tecla-anil.webp',
  './brand/rollo-en-anil/materiales/tecla-consola-anil-pulsada.webp', './brand/rollo-en-anil/materiales/tecla-consola-anil.webp',
  './brand/rollo-en-anil/materiales/tecla-miel-pulsada.webp', './brand/rollo-en-anil/materiales/tecla-miel.webp',
  './brand/rollo-en-anil/materiales/tecla-pulsada.webp', './brand/rollo-en-anil/materiales/tecla.webp',
  './brand/rollo-en-anil/materiales/tray-oscuro.webp', './brand/rollo-en-anil/tema.css'];
const shell = new URL('./index.html', self.registration.scope).href;

// El detector de siluetas de SLHT y FLOW (MediaPipe) vive en dos CDN y pesa unos 10 MB. Se
// guarda la primera vez que se usa, en una caché aparte que sobrevive a las alfas nuevas:
// después funciona sin red y no vuelve a descargarse.
const VISION_CACHE = 'flip-vision-v1';
const VISION = /^https:\/\/(cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision@|storage\.googleapis\.com\/mediapipe-models\/)/;

// El contador de visitas (Cloudflare) nunca se guarda en ninguna caché. Pasa por aquí solo para ponerle un tope: la
// página no da por terminada su carga hasta que responde; con una red que se queda colgada, las cámaras y los
// módulos que se cargan a demanda esperarían con ella. Pasado el tope se da por no cargado, en silencio.
const CONTADOR = 'https://static.cloudflareinsights.com/', CONTADOR_TOPE = 1500;

// Una alfa nueva sustituye a la anterior en cuanto termina de descargarse: quien llega con
// la versión vieja instalada no tiene que cerrar todas las pestañas para recibirla.
// Cada archivo se comprueba con el servidor, sin fiarse de la caché HTTP del navegador. GitHub
// Pages los da por válidos diez minutos: fiándose de ella, quien abrió la app hace poco guardaría
// archivos de la versión vieja con el nombre de la nueva —o una mezcla de las dos, que puede no
// arrancar— y se quedaría así hasta la siguiente publicación, porque la app se sirve siempre de
// esta caché. («no-cache» pregunta siempre; lo que no ha cambiado no se vuelve a descargar.)
// Hay casas que contestan «index.html» mandando a «/» (y «pagina.html» a «pagina»). Lo que llega tras ese salto viene
// marcado como redirigido, y el navegador se niega a abrir una página con una respuesta así: la app no volvería a
// abrir desde esta caché. Por eso lo redirigido se guarda en copia limpia, con el mismo cuerpo y las mismas cabeceras.
const limpia = response => (response.redirected
  ? new Response(response.body, { status: response.status, statusText: response.statusText, headers: response.headers })
  : response);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => Promise.all(ASSETS.map(async url => {
      const response = await fetch(new Request(url, { cache: 'no-cache' }));
      if (!response.ok) throw new TypeError('No se pudo guardar ' + url);
      await cache.put(url, limpia(response));
    })))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('flipnote-filter-') && key !== CACHE).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (request.url.startsWith(CONTADOR)) {
    const corte = new AbortController();
    setTimeout(() => corte.abort(), CONTADOR_TOPE);
    event.respondWith(fetch(request, { signal: corte.signal }).catch(() => Response.error()));
    return;
  }
  if (VISION.test(request.url)) {
    event.respondWith(caches.open(VISION_CACHE).then(async cache => {
      const hit = await cache.match(request.url);
      if (hit) return hit;
      // Siempre con CORS: una respuesta opaca (la de importScripts) ocuparía megas de cuota.
      const response = await fetch(request.url, { mode: 'cors', credentials: 'omit' });
      if (response.ok) cache.put(request.url, response.clone()).catch(() => {});
      return response;
    }));
    return;
  }
  if (!request.url.startsWith(self.registration.scope)) return;
  const url = new URL(request.url);
  const home = new URL('./', self.registration.scope);
  const isHome = request.mode === 'navigate' && (url.pathname === home.pathname || url.pathname === new URL(shell).pathname);
  // Una carpeta con página propia (./estudio2/) se sirve de su index.html guardado, igual que la portada.
  const carpeta = !isHome && request.mode === 'navigate' && url.pathname.endsWith('/') ? new URL('index.html', url.origin + url.pathname).href : null;
  event.respondWith(caches.open(CACHE).then(async cache =>
    (await cache.match(isHome ? shell : carpeta || request)) || fetch(request)
  ));
});
