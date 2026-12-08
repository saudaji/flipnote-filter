// ESTUDIO · IDENTIDAD (docs/estudio2): el generador de identidades dentro de la app.
//
// 1 · Se entra desde MODOS (tarjeta ESTUDIO → IDENTIDAD) y se llega a ocho propuestas dibujadas con los módulos
//     de la casa (flipTipos, flipEfectos, flipGraficos, flipMovimiento), sin errores de página.
// 2 · Cada letra, efecto, gráfico y movimiento del catálogo dibuja, y los efectos de verdad cambian la pieza.
// 3 · «Sacar» deja la pieza en el carrete de FLIP: su imagen y, si se mueve, su GIF y su video.
// 4 · Se vuelve a FLIP con el logotipo y lo sacado está en el carrete de la app.
// 5 · Sin red, la página abre desde la caché del service worker y vuelve al borrador donde se quedó.
//   FLIP_URL no hace falta: levanta su propio servidor.
//   node tests/estudio2.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { launch, PIXEL } = require('./lib/harness.cjs');

const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
function serve(root) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2', '.wav': 'audio/wav' };
  const server = http.createServer((req, res) => {
    let file = decodeURIComponent(req.url.split('?')[0]);
    if (file.endsWith('/')) file += 'index.html';
    fs.readFile(path.join(root, file), (error, data) => {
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

async function main() {
  const docs = path.join(__dirname, '..', 'docs');
  // 0 · Lo que la página pide está en la lista del service worker (sin eso no abre sin red).
  const sw = fs.readFileSync(path.join(docs, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(docs, 'estudio2', 'index.html'), 'utf8');
  const pide = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]).filter(u => !/^(https?:|#)/.test(u) && u !== '../');
  for (const u of pide) {
    const llave = './' + path.posix.normalize('estudio2/' + u);
    assert.ok(sw.includes("'" + llave + "'"), 'el service worker guarda ' + llave);
  }
  assert.ok(sw.includes("'./estudio2/index.html'"), 'el service worker guarda la página');
  step('lo que la página pide está en la caché de la app', { archivos: pide.length });

  const server = await serve(docs);
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await launch();
  try {
    const context = await browser.newContext({ ...PIXEL, acceptDownloads: true });
    await context.addInitScript(() => { window.__flipSesionPrueba = true; try { localStorage.setItem('flip.entrada.vista', '1'); localStorage.setItem('flip.primera.vista', '1'); } catch (_) {} });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    const consola = [];
    page.on('console', m => { if (m.type() === 'error') consola.push(m.text().slice(0, 300)); });
    const bajadas = [];
    page.on('download', d => bajadas.push(d.suggestedFilename()));

    // 1 · Desde la app: MODOS → ESTUDIO → IDENTIDAD.
    await page.goto(origin);
    await until(page, () => document.readyState === 'complete' && typeof flipShell === 'object');
    if (await page.evaluate(() => !document.getElementById('splash').classList.contains('hidden'))) await page.tap('#btnSplashOriginal');
    await until(page, () => document.getElementById('splash').classList.contains('hidden') && flipShell.module() === 'cam');
    await until(page, () => navigator.serviceWorker.getRegistration().then(reg => !!(reg && reg.active && reg.active.state === 'activated')));
    await page.tap('#shellModule');
    const puerta = page.locator('#shellLauncher [data-mode="estudio"] a.launcher-sub');
    await puerta.waitFor({ state: 'visible' });
    const tecla = await puerta.evaluate(a => { const r = a.getBoundingClientRect(), b = a.parentElement.querySelector('button').getBoundingClientRect(); return { texto: a.textContent, alto: Math.round(r.height), altoVecina: Math.round(b.height), arriba: Math.round(r.top - b.top), dentro: r.right <= innerWidth && r.left >= 0 }; });
    assert.equal(tecla.texto, 'IDENTIDAD');
    assert.ok(tecla.alto >= 44 && tecla.alto === tecla.altoVecina && tecla.arriba === 0 && tecla.dentro, 'la tecla IDENTIDAD va en fila con las otras: ' + JSON.stringify(tecla));
    await Promise.all([page.waitForURL('**/estudio2/'), puerta.tap()]);
    await until(page, () => document.readyState === 'complete' && document.querySelectorAll('#gallery .card canvas').length === 8);
    await page.waitForTimeout(600);
    const galeria = await page.evaluate(() => [...document.querySelectorAll('#gallery .card canvas')].map(c => {
      const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, colores = new Set();
      for (let i = 0; i < px.length; i += 4 * 97) colores.add((px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | px[i + 2] >> 4);
      return colores.size;
    }));
    assert.ok(galeria.every(n => n >= 3), 'las ocho propuestas están dibujadas: ' + galeria);
    assert.equal(await page.evaluate(() => [typeof flipTipos, typeof flipEfectos, typeof flipGraficos, typeof flipMovimiento, typeof flipCarrete].every(t => t === 'object')), true, 'con los módulos de la casa');
    step('se entra desde MODOS y hay ocho propuestas', { colores: galeria });

    // 2 · Todo el catálogo dibuja; los efectos cambian la letra y el movimiento la mueve.
    const catalogo = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 432; c.height = 540;
      const firma = () => { const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 7; for (let i = 0; i < px.length; i += 4 * 13) h = (Math.imul(h, 31) + px[i] * 3 + px[i + 1] * 5 + px[i + 2] * 7) >>> 0; return h; };
      const pieza = estilo => { const d = create(0); Object.assign(d.style, { layout: 3, pal: 1, font: 0, effect: 0, motion: 0, finish: 0, kit: 0 }, estilo); Dibujo.arrange(d); return d; };
      const pinta = (estilo, t = 0) => { Dibujo.draw(c, pieza(estilo), null, t); return firma(); };
      const lisa = pinta({});
      const out = { efectos: {}, letras: [], graficos: [], movimientos: {}, acabados: [] };
      Dibujo.effects.forEach((nombre, i) => { if (i) out.efectos[nombre] = pinta({ effect: i }) !== lisa; });
      out.letras = Dibujo.fonts.map((_, i) => pinta({ font: i }));
      out.graficos = Dibujo.kits.map((_, i) => pinta({ kit: i, layout: 1 }));
      Dibujo.motion.forEach((nombre, i) => { if (i) out.movimientos[nombre] = pinta({ motion: i }, .2) !== pinta({ motion: i }, .7); });
      out.acabados = [0, 1, 2].map(i => pinta({ finish: i }));
      out.quieta = pinta({ motion: 0 }, .2) === pinta({ motion: 0 }, .7);
      out.grafica = !!document.createElement('canvas').getContext('webgl2');
      return out;
    });
    assert.equal(catalogo.grafica, true, 'hay WebGL 2 en la prueba');
    for (const [nombre, cambia] of Object.entries(catalogo.efectos)) assert.equal(cambia, true, 'el efecto ' + nombre + ' cambia la letra');
    for (const [nombre, mueve] of Object.entries(catalogo.movimientos)) assert.equal(mueve, true, 'el movimiento ' + nombre + ' mueve la pieza');
    assert.equal(new Set(catalogo.letras).size, catalogo.letras.length, 'cada letra dibuja distinto');
    assert.equal(new Set(catalogo.graficos).size, catalogo.graficos.length, 'cada gráfico dibuja distinto');
    assert.equal(new Set(catalogo.acabados).size, 3, 'cada acabado deja su huella');
    assert.equal(catalogo.quieta, true, 'una pieza quieta no cambia con el tiempo');
    step('el catálogo entero dibuja', { efectos: Object.keys(catalogo.efectos).length, letras: catalogo.letras.length, graficos: catalogo.graficos.length, movimientos: Object.keys(catalogo.movimientos).length });

    // 3 · Editor y «Sacar»: la pieza (que se mueve) cae al carrete de FLIP con su imagen, su GIF y su video.
    await page.tap('#gallery .card');
    await until(page, () => !document.getElementById('editor').hidden && document.getElementById('art').width > 100);
    const editor = await page.evaluate(() => {
      const r = el => { const b = el.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), b: Math.round(b.bottom), r: Math.round(b.right) }; };
      return { arte: r(document.getElementById('art')), sacar: r(document.getElementById('out')), alto: innerHeight, ancho: innerWidth, mueve: Dibujo.seMueve(state.doc), desborda: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    assert.ok(editor.arte.w >= 250 && editor.arte.h >= 300, 'la pieza se ve grande en el teléfono: ' + JSON.stringify(editor.arte));
    assert.ok(editor.sacar.b <= editor.alto && editor.sacar.r <= editor.ancho && editor.sacar.h >= 44 && !editor.desborda, '«Sacar» queda a la mano y nada se sale de la pantalla: ' + JSON.stringify(editor));
    assert.equal(editor.mueve, true, 'la propuesta trae movimiento');
    await page.tap('#out');
    const dicho = await until(page, () => { const s = document.getElementById('status').textContent; return /EN EL CARRETE|NO SE GUARDÓ/.test(s) ? s : null; }, null, 120000);
    assert.match(dicho, /EN EL CARRETE · 3 ARCHIVOS/, 'salen imagen, GIF y video: ' + dicho + ' · ' + consola.slice(-3).join(' | '));
    const tomas = await page.evaluate(async () => Promise.all((await flipCarrete.list()).map(async f => { const g = await flipCarrete.get(f.id); return { nombre: g.filename, tipo: g.blob.type, peso: g.blob.size, mini: (g.thumb || '').length > 200, fuera: f.saved }; })));
    const de = tipo => tomas.find(t => t.tipo.startsWith(tipo));
    assert.equal(tomas.length, 3, 'tres tomas en el carrete: ' + JSON.stringify(tomas));
    assert.ok(de('image/png') && de('image/png').peso > 20000, 'la imagen: ' + JSON.stringify(tomas));
    assert.ok(de('image/gif') && de('image/gif').peso > 20000, 'el GIF: ' + JSON.stringify(tomas));
    assert.ok(de('video/') && de('video/').peso > 20000, 'el video: ' + JSON.stringify(tomas));
    assert.ok(tomas.every(t => t.mini && /^flip-umbral-/.test(t.nombre)), 'cada toma con su nombre y su miniatura: ' + JSON.stringify(tomas));
    // (y salen solas al aparato, como una toma de la cámara: tres descargas con su nombre, ningún zip)
    await page.waitForTimeout(400);
    assert.deepEqual(bajadas.slice().sort(), tomas.map(t => t.nombre).sort(), 'cada archivo baja solo, con su nombre: ' + bajadas);
    assert.ok(tomas.every(t => t.fuera), 'el carrete sabe que ya salieron: ' + JSON.stringify(tomas));
    step('«Sacar» deja imagen, GIF y video en el carrete y en el aparato', tomas.map(t => t.tipo + ' ' + Math.round(t.peso / 1024) + ' KB'));

    // 4 · Lo recién sacado se repasa ahí mismo (moviéndose) y, de un toque, en el carrete de FLIP abierto en esa toma.
    const repaso = await page.evaluate(() => {
      const m = document.querySelector('#reelPreview img, #reelPreview video'), teclas = [...document.querySelectorAll('#rail button')].map(b => b.textContent);
      return { hay: !!m, etiqueta: m && m.tagName, teclas, desborda: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    assert.ok(repaso.hay && !repaso.desborda, 'la pieza sacada se ve al terminar: ' + JSON.stringify(repaso));
    assert.ok(repaso.teclas.includes('CARRETE ›') && !repaso.teclas.some(t => /ZIP/i.test(t)), 'el repaso lleva al carrete, sin zip: ' + repaso.teclas);
    const elegida = await page.evaluate(() => reel[gameIndex].files[reelFile % reel[gameIndex].files.length].id);
    await Promise.all([page.waitForURL(origin + '/'), page.getByRole('button', { name: 'Ver en el carrete de FLIP' }).tap()]);
    await until(page, () => document.readyState === 'complete' && typeof flipShell === 'object' && document.getElementById('shellViewer').classList.contains('is-open') && !!document.querySelector('#viewerStage img, #viewerStage video') && !!document.querySelector('#viewerRoll [aria-selected="true"]'));
    const enCasa = await page.evaluate(async () => ({
      tomas: (await flipCarrete.list()).length, portada: !document.getElementById('splash').classList.contains('hidden'),
      tira: document.querySelectorAll('#viewerRoll [data-toma]').length, elegida: Number(document.querySelector('#viewerRoll [aria-selected="true"]').dataset.toma),
      pendientes: !document.getElementById('viewerAllRow').hidden, recado: sessionStorage.getItem('flip.carrete.ver'),
    }));
    assert.equal(enCasa.tomas, 3, 'la app ve las tres tomas');
    assert.equal(enCasa.portada, false, 'se vuelve a la app sin pasar por la portada');
    assert.equal(enCasa.tira, 3, 'las tres en la tira del carrete');
    assert.equal(enCasa.elegida, elegida, 'el carrete abre en la toma que se estaba viendo');
    assert.equal(enCasa.pendientes, false, 'nada queda pendiente de bajar');
    assert.equal(enCasa.recado, null, 'el recado se consume: recargar no vuelve a abrir el carrete');
    // (el GIF y el video se mueven en el carrete: uno es imagen animada, el otro un video en bucle)
    const seMueven = await page.evaluate(async () => {
      const out = {};
      // (la tira se vuelve a pintar con cada toque: se busca la tecla cada vez)
      for (const id of [...document.querySelectorAll('#viewerRoll [data-toma]')].map(k => k.dataset.toma)) {
        document.querySelector('#viewerRoll [data-toma="' + id + '"]').click(); await new Promise(ok => setTimeout(ok, 600));
        const m = document.querySelector('#viewerStage img, #viewerStage video'), ficha = await flipCarrete.get(Number(id));
        out[ficha.blob.type.split(';')[0]] = m.tagName === 'VIDEO' ? (m.loop && m.autoplay ? 'video en bucle' : 'video') : 'imagen';
      }
      return out;
    });
    assert.equal(seMueven['image/gif'], 'imagen', 'el GIF se ve como imagen animada: ' + JSON.stringify(seMueven));
    assert.ok(Object.entries(seMueven).some(([tipo, como]) => tipo.startsWith('video/') && como === 'video en bucle'), 'el video corre en bucle: ' + JSON.stringify(seMueven));
    step('el repaso lleva al carrete de FLIP, abierto en la toma', { ...enCasa, seMueven });

    // 5 · Sin red, IDENTIDAD abre desde la caché.
    await context.setOffline(true);
    await page.goto(origin + '/estudio2/');
    await until(page, () => document.readyState === 'complete' && typeof flipEfectos === 'object' && typeof Dibujo === 'object' && !document.getElementById('editor').hidden && document.getElementById('art').width > 100);
    const vuelta = await page.evaluate(() => ({ titulo: document.getElementById('docTitle').textContent, letra: getComputedStyle(document.body).fontFamily.split(',')[0], cargada: document.fonts.check('600 16px Chivo') }));
    assert.equal(vuelta.titulo, 'UMBRAL', 'vuelve al borrador donde se quedó');
    await context.setOffline(false);
    step('sin red abre desde la caché, en el borrador donde se quedó', vuelta);

    assert.deepEqual(errors, [], 'sin errores de página: ' + errors.join(' | '));
    console.log('PASS · ESTUDIO · IDENTIDAD dentro de la app');
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
