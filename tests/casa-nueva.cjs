// La app en una casa que redirige las páginas. Hay alojamientos que contestan «/index.html» mandando a «/», y
// «/pagina.html» a «/pagina» (salto 308), y sirven cada archivo sin caducidad en la caché del navegador. Lo que el
// service worker recibe tras ese salto viene marcado como redirigido, y el navegador se niega a abrir una página con
// una respuesta así: guardada tal cual, la app abre la primera vez (desde la red) y ya no vuelve a abrir (desde la
// caché). Esta prueba levanta una casa así y comprueba que la app abre, se instala, vuelve a abrir desde su caché,
// abre también la página de salida del escenario y sigue abriendo sin red. Con el service worker de la versión
// anterior (v142) comprueba que el fallo era real: sin esa parte, la prueba no demostraría nada.
//   FLIP_URL no hace falta: levanta su propio servidor.
//   node tests/casa-nueva.cjs [--ref 8be199d]
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, PIXEL, ENGINE } = require('./lib/harness.cjs');

const args = process.argv.slice(2);
const refAt = args.indexOf('--ref');
const oldRef = refAt >= 0 ? args[refAt + 1] : '8be199d';
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const docs = path.join(__dirname, '..', 'docs');

// Como esa casa: «x.html» salta a «x», «index.html» a su carpeta, y nada se da por válido sin preguntar.
function serve(swBody) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ttf': 'font/ttf', '.otf': 'font/otf' };
  const saltos = [];
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url.endsWith('/index.html') || (url.endsWith('.html') && fs.existsSync(path.join(docs, url)))) {
      const a = url.endsWith('/index.html') ? url.slice(0, -'index.html'.length) : url.slice(0, -'.html'.length);
      saltos.push(url);
      res.writeHead(308, { Location: a }); res.end(); return;
    }
    let file = url.endsWith('/') ? url + 'index.html' : url;
    if (!path.extname(file) && fs.existsSync(path.join(docs, file + '.html'))) file += '.html';
    const body = file === '/sw.js' && swBody ? swBody : null;
    const send = data => {
      const etag = '"' + crypto.createHash('sha1').update(data).digest('hex').slice(0, 20) + '"';
      const same = req.headers['if-none-match'] === etag;
      res.writeHead(same ? 304 : 200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'public, max-age=0, must-revalidate', ETag: etag });
      res.end(same ? undefined : data);
    };
    if (body) { send(body); return; }
    fs.readFile(path.join(docs, file), (error, data) => { if (error) { res.writeHead(404); res.end(); } else send(data); });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, saltos, base: 'http://127.0.0.1:' + server.address().port })));
}
async function until(page, fn, arg, timeout = 60000) {
  const began = Date.now();
  for (;;) {
    try { const value = await page.evaluate(fn, arg); if (value) return value; } catch (_) {}
    if (Date.now() - began > timeout) throw new Error('no se cumple a tiempo: ' + String(fn).slice(0, 110));
    await page.waitForTimeout(250);
  }
}
// Abre la casa, espera a que el service worker mande en la página con su caché llena y dice cómo guardó la portada.
async function instala(browser, casa) {
  const context = await browser.newContext({ ...PIXEL });
  const page = await context.newPage();
  await page.goto(casa.base + '/');
  const guardada = await until(page, async () => {
    if (!navigator.serviceWorker.controller) return null;
    const nombre = (await caches.keys()).find(k => k.startsWith('flipnote-filter-'));
    const portada = nombre && await (await caches.open(nombre)).match('./index.html');
    return portada ? { cache: nombre, redirigida: portada.redirected, bytes: (await portada.clone().arrayBuffer()).byteLength } : null;
  });
  return { context, page, guardada };
}
const abre = async (page, url) => {
  try {
    const r = await page.goto(url, { waitUntil: 'load', timeout: 20000 });
    return { ok: !!r && r.ok(), porServiceWorker: !!r && r.fromServiceWorker(), portada: await page.evaluate(() => !!document.getElementById('btnSplashOriginal')) };
  } catch (error) { return { ok: false, error: String(error.message).split('\n')[0].slice(0, 90) }; }
};

async function main() {
  const browser = await launch();
  try {
    // 1 · Con el service worker de la versión anterior, en esta casa: la portada queda guardada como redirigida y
    //     la app ya no vuelve a abrir. (Solo Chromium: es donde se comprobó el fallo; el otro motor se mide abajo.)
    if (ENGINE === 'chromium') {
      const viejo = execFileSync('git', ['show', oldRef + ':docs/sw.js'], { maxBuffer: 5 << 20 });
      const casa = await serve(viejo);
      try {
        const { context, page, guardada } = await instala(browser, casa);
        const otra = await abre(page, casa.base + '/');
        await context.close();
        step('Versión anterior en la casa que redirige: la app no vuelve a abrir', { guardada, segundaVez: otra });
        assert.equal(guardada.redirigida, true, 'guardó la portada tal como llegó, redirigida');
        assert.equal(otra.ok, false, 'el navegador rechaza esa respuesta para abrir la página');
      } finally { casa.server.close(); }
    }

    // 2 · Con el service worker de ahora: copia limpia, y la app vuelve a abrir desde su caché.
    const casa = await serve(null);
    try {
      const { context, page, guardada } = await instala(browser, casa);
      const errors = [];
      page.on('pageerror', e => errors.push(String(e && e.message || e)));
      const otra = await abre(page, casa.base + '/');
      const conNombre = await abre(page, casa.base + '/index.html');
      const escenario = await abre(page, casa.base + '/stage-out.html');
      const iguales = await page.evaluate(async () => {
        const nombre = (await caches.keys()).find(k => k.startsWith('flipnote-filter-')), cache = await caches.open(nombre);
        const llaves = await cache.keys(), malas = [];
        for (const k of llaves) { const r = await cache.match(k); if (r.redirected || !r.ok) malas.push(new URL(k.url).pathname); }
        return { guardados: llaves.length, redirigidos: malas };
      });
      // sin red: lo guardado basta para abrir
      await context.setOffline(true);
      const sinRed = await abre(page, casa.base + '/');
      await context.setOffline(false);
      await context.close();
      step('Service worker de ahora en la casa que redirige', { guardada, segundaVez: otra, conNombre, escenario, sinRed, ...iguales, saltosVistos: [...new Set(casa.saltos)] });
      assert.equal(guardada.redirigida, false, 'la portada se guarda en copia limpia');
      assert.ok(guardada.bytes > 100000, 'con su cuerpo entero');
      assert.deepEqual(iguales.redirigidos, [], 'nada de lo guardado queda marcado como redirigido');
      assert.ok(casa.saltos.includes('/index.html') && casa.saltos.includes('/stage-out.html'), 'la casa sí redirigió esas páginas');
      for (const [nombre, r] of Object.entries({ otra, conNombre, sinRed })) {
        assert.equal(r.ok, true, nombre + ': abre'); assert.equal(r.porServiceWorker, true, nombre + ': desde la caché'); assert.equal(r.portada, true, nombre + ': es la app');
      }
      assert.equal(escenario.ok, true, 'la página de salida del escenario abre');
      assert.deepEqual(errors, []);
    } finally { casa.server.close(); }
    console.log('CASA NUEVA PASS · ' + ENGINE);
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
