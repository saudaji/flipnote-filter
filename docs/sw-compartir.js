// REFERENCIAS · lo que se comparte a FLIP desde otra app (Android, con FLIP instalada).
// El manifiesto declara FLIP como destino de «Compartir» (share_target): el sistema manda lo
// compartido por POST, en multipart/form-data, a ./compartir. Aquí se guarda la imagen en una caché
// propia y se abre la app con «?compartida=1»; CLON la recoge al abrir (referencias.js), la clona por
// el mismo camino que una foto abierta con ABRIR, y la borra de aquí. Si llega solo texto o un enlace
// (no hay imagen que clonar), se abre CLON sin referencia (?compartida=0) y ya.
// No se descarga nada de fuera: solo cuenta el archivo que viene dentro de lo compartido.
// Se carga desde sw.js:  importScripts('./sw-compartir.js');
(function () {
  'use strict';
  // (no empieza por «flipnote-filter-»: la limpieza de cachés viejas de sw.js no la toca)
  var CACHE = 'flip-compartida';
  var KEY = './compartida/imagen';
  var IMAGEN = /\.(png|jpe?g|webp|gif|avif|bmp|heic|heif)$/i;
  var esImagen = function (f) {
    return !!f && typeof f === 'object' && f.size > 0 && (/^image\//i.test(f.type || '') || (!f.type && IMAGEN.test(f.name || '')));
  };
  self.addEventListener('fetch', function (event) {
    var request = event.request;
    if (request.method !== 'POST') return;
    var scope = self.registration.scope;
    const url = new URL(request.url);
    if (url.origin !== new URL(scope).origin || url.pathname !== new URL('./compartir', scope).pathname) return;
    event.respondWith((async function () {
      var llego = false;
      try {
        var form = await request.formData();
        // la primera imagen (si mandan varias, cuenta una: CLON aprende de una referencia)
        var file = form.getAll('imagen').find(esImagen);
        if (file) {
          var cache = await caches.open(CACHE);
          await cache.put(new URL(KEY, scope).href, new Response(file, { headers: {
            'Content-Type': file.type || 'application/octet-stream',
            'X-Flip-Nombre': encodeURIComponent(file.name || ''),
            'X-Flip-Llego': String(Date.now()),
          } }));
          llego = true;
        }
      } catch (_) {}
      return Response.redirect(new URL('./?compartida=' + (llego ? '1' : '0'), scope).href, 303);
    })());
  });
})();

// Este archivo ya lo importa el servicio principal. La instalación también espera a la guía.
importScripts('./guia.js');
self.addEventListener('install', event => {
  const archivos = ['./guia.js', './primera-vez.js', ...globalThis.flipInventario.archivos];
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(archivos.map(url => new Request(url, {cache:'reload'})))));
});
