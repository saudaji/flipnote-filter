// La versión a la vista y la versión nueva que entra sola.
//
// 1 · El pie de la portada dice qué versión corre, y es la misma que la del service worker (CACHE) y la de
//     telemetria.js: quien abre FLIP sabe cuál tiene sin adivinar.
// 2 · En un teléfono la app casi nunca se abre «de cero»: se vuelve a la misma página. Con la app en uso (la
//     portada ya quedó atrás), al volver a ella pregunta si hay versión nueva; la nueva se instala sin
//     interrumpir, y a la siguiente vuelta entra sola y cae donde se estaba. Grabando no se toca.
//   FLIP_URL no hace falta: levanta su propio servidor.
//   node tests/version-entra.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, PIXEL } = require('./lib/harness.cjs');

const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
function serve(getRoot) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2', '.wav': 'audio/wav' };
  const server = http.createServer((req, res) => {
    let file = decodeURIComponent(req.url.split('?')[0]);
    if (file === '/') file = '/index.html';
    fs.readFile(path.join(getRoot(), file), (error, data) => {
      if (error) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
async function until(page, fn, arg, timeout = 40000) {
  const began = Date.now();
  for (;;) {
    try { const value = await page.evaluate(fn, arg); if (value) return value; } catch (_) {}
    if (Date.now() - began > timeout) throw new Error('no se cumple a tiempo: ' + String(fn).slice(0, 110));
    await page.waitForTimeout(250);
  }
}
// La página se va al fondo o vuelve al frente (lo que hace el teléfono al cambiar de app).
const visible = (page, si) => page.evaluate(v => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'visible' : 'hidden') });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => !v });
  document.dispatchEvent(new Event('visibilitychange'));
}, si);

async function main() {
  const repo = path.join(__dirname, '..');
  const current = path.join(repo, 'docs');
  const read = name => fs.readFileSync(path.join(current, name), 'utf8');
  const cache = read('sw.js').match(/const CACHE = '([^']+)'/)[1];
  const numero = 'v' + cache.match(/-v(\d+(?:\.\d+)?)/)[1];   // (admite versiones de punto: v170.1)

  // 0 · Las tres versiones escritas dicen lo mismo.
  assert.ok(read('telemetria.js').includes("const VERSION = '" + cache + "'"), 'telemetria.js lleva la versión del service worker');
  assert.ok(read('index.html').includes('id="flipVersion">' + numero + '<'), 'el pie de la portada lleva ' + numero);
  step('la versión escrita coincide en sw.js, telemetria.js e index.html', { cache, numero });

  // La «anterior» es esta misma app con otro nombre de caché: lo que se prueba es cómo recibe a la que sigue.
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), 'flip-anterior-'));
  execFileSync('cp', ['-R', current, path.join(previous, 'docs')]);
  const viejo = path.join(previous, 'docs');
  const cacheViejo = cache.replace(/-v\d+(?:\.\d+)?/, '-v0');
  for (const name of ['sw.js', 'telemetria.js']) fs.writeFileSync(path.join(viejo, name), fs.readFileSync(path.join(viejo, name), 'utf8').replace(cache, cacheViejo));
  fs.writeFileSync(path.join(viejo, 'index.html'), fs.readFileSync(path.join(viejo, 'index.html'), 'utf8').replace('id="flipVersion">' + numero + '<', 'id="flipVersion">v0<'));

  let root = viejo;
  const server = await serve(() => root);
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await launch();
  try {
    const context = await browser.newContext({ ...PIXEL });
    await context.addInitScript(() => { window.__flipSesionPrueba = true; localStorage.setItem('flip.entrada.vista', '1'); localStorage.setItem('flip.primera.vista', '1'); /* quien ya usaba FLIP */ });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));

    // 1 · La portada dice la versión, a la vista y sin encimarse con la nota.
    await page.goto(origin);
    await until(page, () => navigator.serviceWorker.ready.then(() => document.readyState === 'complete'));
    const pie = await page.evaluate(() => {
      const caja = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, b: r.bottom }; };
      const v = document.getElementById('flipVersion'), n = document.getElementById('splashNota');
      return { texto: v.textContent, v: caja(v), n: caja(n), alto: innerHeight, ancho: innerWidth, opacidad: +getComputedStyle(v).opacity, cuerpo: parseFloat(getComputedStyle(v).fontSize) };
    });
    assert.equal(pie.texto, 'v0');
    assert.ok(pie.v.w > 8 && pie.v.h > 8 && pie.v.b <= pie.alto && pie.v.x >= 0 && pie.v.x + pie.v.w <= pie.ancho, 'la versión se ve entera: ' + JSON.stringify(pie));
    assert.ok(pie.v.y >= pie.n.b - 1, 'la versión va debajo de la nota, sin encimarse: ' + JSON.stringify(pie));
    assert.ok(pie.cuerpo >= 10 && pie.opacidad >= 0.6, 'la versión se alcanza a leer: ' + JSON.stringify(pie));
    step('el pie de la portada dice la versión', { texto: pie.texto, y: Math.round(pie.v.y), alto: pie.alto });

    // 2 · Se entra a la cámara y la app queda en uso, con su service worker al mando.
    await until(page, () => navigator.serviceWorker.getRegistration().then(reg => !!(reg && reg.active && reg.active.state === 'activated')));
    await page.reload(); await page.waitForLoadState('load');      // (la primera visita arranca sin service worker: se abre otra vez, como quien ya la usaba)
    await until(page, () => !!navigator.serviceWorker.controller && document.readyState === 'complete' && typeof flipSesion === 'object');
    if (await page.evaluate(() => !document.getElementById('splash').classList.contains('hidden'))) await page.tap('#btnSplashOriginal');
    await until(page, () => document.getElementById('splash').classList.contains('hidden') && flipShell.module() === 'cam' && vid.videoWidth > 0);
    await page.waitForTimeout(900);                        // (la instantánea de la sesión se escribe medio segundo después del toque)
    await page.evaluate(() => { window.__mismaPagina = true; });
    step('app en uso con la versión anterior', { cache: cacheViejo });

    // 3 · Se publica la nueva. Volver a la app antes de un minuto no pregunta; después, sí, y la nueva se instala
    //     sin recargar ni interrumpir.
    root = current;
    await page.evaluate(() => { window.__preguntas = 0; const r = ServiceWorkerRegistration.prototype, u = r.update; r.update = function () { window.__preguntas++; return u.call(this); }; });
    await visible(page, false); await visible(page, true);
    assert.equal(await page.evaluate(() => window.__preguntas), 0, 'antes de un minuto no vuelve a preguntar');
    await page.evaluate(() => { const real = performance.now.bind(performance); performance.now = () => real() + 61000; });
    await visible(page, false); await visible(page, true);
    assert.equal(await page.evaluate(() => window.__preguntas), 1, 'al volver a la app pregunta si hay versión nueva');
    await until(page, name => caches.keys().then(keys => keys.includes(name) && keys.filter(k => k.startsWith('flipnote-filter-')).length === 1), cache);
    await until(page, () => navigator.serviceWorker.getRegistration().then(reg => !!(reg && reg.active && reg.active.state === 'activated' && !reg.installing && !reg.waiting)));
    await page.waitForTimeout(1200);
    assert.equal(await page.evaluate(() => window.__mismaPagina === true && document.getElementById('flipVersion').textContent), 'v0', 'con la app en uso la nueva no interrumpe: sigue la misma página');
    const aviso = await page.evaluate(() => [...document.querySelectorAll('.flip-toast')].map(t => t.textContent).join(' | '));
    assert.match(aviso, /versión nueva/, 'avisa de la versión nueva: ' + aviso);
    step('la versión nueva se instala sin interrumpir', { aviso });

    // 4 · Grabando no entra: se deja para la vuelta siguiente.
    await page.evaluate(() => document.getElementById('btnCapture').classList.add('recording'));
    await visible(page, false); await visible(page, true);
    await page.waitForTimeout(800);
    assert.equal(await page.evaluate(() => window.__mismaPagina === true), true, 'grabando no se recarga');
    await page.evaluate(() => document.getElementById('btnCapture').classList.remove('recording'));
    step('grabando no se toca');

    // 5 · A la siguiente vuelta entra sola y cae donde se estaba: en la cámara, sin portada.
    const antes = await page.evaluate(() => ({ familia: camFamily, variante: camVariant }));
    await visible(page, false);
    await Promise.all([page.waitForEvent('load', { timeout: 20000 }), visible(page, true).catch(() => {})]);
    await until(page, () => document.readyState === 'complete' && typeof flipShell === 'object' && window.__mismaPagina !== true);
    const despues = await until(page, () => (document.getElementById('splash').classList.contains('hidden') && flipShell.module() === 'cam' && vid.videoWidth > 0
      ? { version: document.getElementById('flipVersion').textContent, familia: camFamily, variante: camVariant, mando: !!navigator.serviceWorker.controller } : null));
    assert.equal(despues.version, numero, 'la página que queda es la versión nueva');
    assert.deepEqual([despues.familia, despues.variante], [antes.familia, antes.variante], 'vuelve a la misma cámara');
    const caches = await page.evaluate(() => caches.keys().then(keys => keys.filter(k => k.startsWith('flipnote-filter-'))));
    assert.deepEqual(caches, [cache], 'queda una sola caché, la nueva');
    assert.deepEqual(errors, [], 'sin errores de página: ' + errors.join(' | '));
    step('a la siguiente vuelta entra sola y cae donde estaba', despues);
    console.log('PASS · la versión a la vista y la nueva que entra sola (' + numero + ')');
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
