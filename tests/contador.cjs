// El contador de visitas anónimas (Cloudflare Web Analytics): una sola etiqueta por página publicada, con sus tres
// atributos, async y nada más; no retrasa la cámara, falla en silencio, el service worker no lo guarda y no se cruza con la
// telemetría. Las respuestas son de mentira: ninguna prueba cuenta como visita.
//   FLIP_URL=http://127.0.0.1:<puerto> node tests/contador.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, pickCamera, cierraPrimera, PIXEL, URL: BASE } = require('./lib/harness.cjs');

const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const docs = path.join(__dirname, '..', 'docs');
const BEACON = 'https://static.cloudflareinsights.com/beacon.min.js';
const ETIQUETA = `<script type="module" async src="${BEACON}" data-cf-beacon='{"token": "b99eea9d370948549704170afa8447a6"}'></script>`;
const casa = process.env.FLIP_URL || BASE || 'http://127.0.0.1:8760';

function paginas(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? paginas(p) : e.name.endsWith('.html') ? [p] : [];
  });
}

async function abre(browser, modo, { sw = false, camara } = {}) {
  const context = await browser.newContext({ ...PIXEL, serviceWorkers: sw ? 'allow' : 'block' });
  const cuelga = { ya: modo === 'colgado' }, errors = [];
  await context.route(u => /cloudflareinsights\.com$/.test(u.hostname), route =>
    cuelga.ya ? undefined : modo === 'bloqueado' ? route.abort()
      : route.fulfill({ contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: 'window.__contador = (window.__contador || 0) + 1;' }));
  if (camara) await context.addInitScript(c => { if (!localStorage.getItem('flipSettings')) localStorage.setItem('flipSettings', JSON.stringify(c)); }, camara);
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  return { context, page, errors, cuelga };
}
async function camara(page) {
  const t = Date.now();
  await page.locator('#btnSplashOriginal').click({ noWaitAfter: true });
  await page.waitForFunction(() => typeof vid !== 'undefined' && vid.videoWidth > 0, null, { timeout: 8000 });
  return Date.now() - t;
}

async function main() {
  // 1 · Lo escrito.
  const todas = paginas(docs);
  for (const p of todas) {
    const s = fs.readFileSync(p, 'utf8'), rel = path.relative(docs, p);
    assert.equal(s.split('cloudflareinsights').length - 1, 1, rel + ': una sola vez');
    assert.match(s.slice(s.indexOf(ETIQUETA) + ETIQUETA.length), /^\s*<\/body>/, rel + ': la etiqueta exacta, justo antes de cerrar body');
    assert.ok(!/Content-Security-Policy/i.test(s), rel + ': si algún día hay CSP, tiene que permitir el contador');
  }
  const sw = fs.readFileSync(path.join(docs, 'sw.js'), 'utf8');
  assert.ok(!sw.match(/const ASSETS = \[[\s\S]*?\];/)[0].includes('cloudflareinsights'), 'no se precarga');
  assert.ok(!/cloudflare|__cfBeacon/i.test(fs.readFileSync(path.join(docs, 'telemetria.js'), 'utf8')), 'la telemetría no sabe del contador');
  const app = fs.readFileSync(path.join(docs, 'index.html'), 'utf8');
  assert.ok(!app.includes('Nada se sube') && app.includes('Tus fotos y videos no se suben.'), 'la portada dice lo que pasa');
  step('Una etiqueta exacta por página publicada', { paginas: todas.length });

  const browser = await launch();
  try {
    // 2 · Con red, bloqueado y colgado: la cámara abre y no hay errores.
    const ms = {};
    for (const modo of ['ok', 'bloqueado', 'colgado']) {
      const { context, page, errors } = await abre(browser, modo);
      await page.goto(casa, { waitUntil: 'commit' });
      ms[modo] = await camara(page);
      if (modo === 'ok') assert.equal(await page.evaluate(() => window.__contador), 1, 'se carga una vez');
      if (modo === 'colgado') {   // (primera visita, sin service worker que ponga el tope)
        await cierraPrimera(page);
        for (const [familia, variante] of [['FILM', 'RETRATO400'], ['COMIC', 'GRABADO'], ['CONSOLA', 'B128'], ['CLON', null]]) {
          const antes = Date.now();
          await pickCamera(page, familia, variante || undefined);
          await page.waitForFunction(f => camFamily === f && !_flipPendingCamera(f), familia, { timeout: 8000 });
          ms['colgado ' + familia] = Date.now() - antes;
        }
        assert.equal(await page.evaluate(() => document.readyState), 'interactive', 'la red sigue colgada');
      }
      assert.equal(await page.locator('#flipBootFail').count(), 0);
      assert.deepEqual(errors, []);
      if (modo === 'ok') {
        await page.evaluate(() => document.getElementById('telePanel').showModal());
        const aviso = page.locator('#teleVisitas');
        assert.equal(await aviso.isVisible(), true);
        assert.match(await aviso.innerText(), /visitas anónimas/);
        assert.ok(await aviso.evaluate(el => parseFloat(getComputedStyle(el).fontSize)) >= 16);
      }
      await context.close();
    }
    step('La cámara abre con el contador, sin él y con él colgado', ms);

    // 3 · Con el service worker: no queda en ninguna caché y una red colgada no deja la app a medias.
    const t = await abre(browser, 'ok', { sw: true, camara: { camFamily: 'FILM', camVariant: 'RETRATO400' } });
    await t.page.goto(casa);
    await t.page.evaluate(() => navigator.serviceWorker.ready);
    await t.page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
    await t.page.reload();
    assert.equal(await t.page.evaluate(() => window.__contador), 1);
    const enCache = () => t.page.evaluate(async () => {
      const todo = [];
      for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) todo.push(r.url);
      return { total: todo.length, contador: todo.filter(u => /cloudflare/.test(u)).length };
    });
    const cache = await enCache();
    assert.ok(cache.total > 100); assert.equal(cache.contador, 0, 'el contador no se guarda');
    t.cuelga.ya = true;
    const antes = Date.now();
    await t.page.goto(casa, { waitUntil: 'commit' });
    await t.page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 6000 });
    const carga = Date.now() - antes;
    await camara(t.page);
    await t.page.waitForFunction(() => window.flipFilm && camFamily === 'FILM', null, { timeout: 8000 });
    assert.equal((await enCache()).contador, 0);
    // 4 · Sin conexión.
    await t.context.setOffline(true);
    await t.page.goto(casa, { waitUntil: 'commit' });
    await camara(t.page);
    assert.deepEqual(t.errors, []);
    step('Con service worker: fuera de la caché, colgado y sin conexión no estorba', { ...cache, cargaColgadoMs: carga });
    await t.context.close();
  } finally { await browser.close(); }
  console.log('CONTADOR PASS');
}
main().catch(e => { console.error(e); process.exitCode = 1; });
