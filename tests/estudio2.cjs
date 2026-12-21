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

    // 1 · Desde la app: MODOS → ESTUDIO (estudio-uno: un toque).
    await page.goto(origin);
    await until(page, () => document.readyState === 'complete' && typeof flipShell === 'object');
    if (await page.evaluate(() => !document.getElementById('splash').classList.contains('hidden'))) await page.tap('#btnSplashOriginal');
    await until(page, () => document.getElementById('splash').classList.contains('hidden') && flipShell.module() === 'cam');
    await until(page, () => navigator.serviceWorker.getRegistration().then(reg => !!(reg && reg.active && reg.active.state === 'activated')));
    await page.tap('#shellModule');
    // (estudio-uno) ESTUDIO es una sola tarjeta, de un toque, que abre su página (ya no hay tecla IDENTIDAD dentro)
    const puerta = page.locator('#shellLauncher [data-mode="estudio"]');
    await puerta.waitFor({ state: 'visible' });
    await page.waitForTimeout(400);   // (en CONFETI las fichas entran escalando, ≤ 300 ms: se miden ya asentadas)
    const tecla = await puerta.evaluate(a => { const r = a.getBoundingClientRect(), b = document.querySelector('#shellLauncher [data-mode="stage"]').getBoundingClientRect(); return { texto: a.textContent.trim(), alto: Math.round(r.height), altoVecina: Math.round(b.height), dentro: r.right <= innerWidth && r.left >= 0, puerta: a.dataset.puerta }; });
    assert.equal(tecla.texto, 'ESTUDIO');
    assert.ok(tecla.alto >= 44 && tecla.alto === tecla.altoVecina && tecla.dentro && tecla.puerta === './estudio2/', 'la tarjeta ESTUDIO mide como STAGE y lleva a su página: ' + JSON.stringify(tecla));
    await Promise.all([page.waitForURL('**/estudio2/'), puerta.tap()]);
    await until(page, () => document.readyState === 'complete' && document.querySelectorAll('#gallery .card canvas').length === 8);
    // (el bucle las pinta de a pocas por cuadro: con la máquina cargada, las ocho tardan más de 600 ms)
    await until(page, () => [...document.querySelectorAll('#gallery .card canvas')].every(c => {
      const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, colores = new Set();
      for (let i = 0; i < px.length; i += 4 * 97) colores.add((px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | px[i + 2] >> 4);
      return colores.size >= 3;
    }));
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
    // (ESTUDIO único: SACAR, arriba, saca de un toque)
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

    // 4 · Lo recién sacado se repasa ahí mismo (moviéndose: VER › del aviso) y, de un toque, en el carrete de FLIP abierto
    //     en esa toma.
    await page.tap('#avisoVer');
    await until(page, () => !!document.querySelector('#reelPreview img, #reelPreview video'));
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

    // 6 · MIS PROYECTOS. Abrir la propuesta creó un proyecto, guardado en el aparato con su miniatura, y sobrevivió
    //     a ir a FLIP y volver sin red (arriba). Desde la cabecera se ve la galería; se retoma, duplica, renombra y borra.
    const guardados = () => page.evaluate(async () => (await flipProyectos.lista()).map(p => ({ id: p.id, nombre: p.nombre, mini: !!(p.mini && p.mini.size > 500), titulo: p.doc.objects.find(o => o.role === 'title').text })));
    const primero = await guardados();
    assert.equal(primero.length, 1, 'abrir una propuesta crea un proyecto: ' + JSON.stringify(primero));
    assert.ok(primero[0].nombre === 'UMBRAL' && primero[0].mini, 'con el título por nombre y su miniatura: ' + JSON.stringify(primero));
    assert.equal(await page.evaluate(() => state.id), primero[0].id, 'al recargar vuelve al proyecto abierto');
    // (ESTUDIO único: ‹ lleva a la portada, que trae MIS PROYECTOS)
    await page.tap('#back');
    await until(page, () => !document.getElementById('home').hidden && document.querySelectorAll('#lista .proyecto[data-id] img').length === 1 && document.querySelector('#lista .proyecto[data-id] img').naturalWidth > 0);
    const tarjeta = await page.evaluate(() => { const c = document.querySelector('#lista .proyecto[data-id]'), r = c.getBoundingClientRect(), mas = c.querySelector('.mas').getBoundingClientRect(); return { nombre: c.querySelector('b').textContent, fecha: c.querySelector('small').textContent, cuenta: document.getElementById('tope').textContent, ancho: Math.round(r.width), mas: Math.round(Math.min(mas.width, mas.height)), dentro: r.right <= innerWidth }; });
    assert.ok(tarjeta.nombre === 'UMBRAL' && /^HOY \d\d:\d\d$/.test(tarjeta.fecha) && tarjeta.cuenta === '1 / 50' && tarjeta.mas >= 44 && tarjeta.dentro, 'la galería muestra miniatura, nombre, fecha y la cuenta: ' + JSON.stringify(tarjeta));
    await page.tap('#lista .proyecto[data-id] .abre');
    await until(page, (id) => !document.getElementById('editor').hidden && state.id === id, primero[0].id);
    await page.tap('#back');
    await until(page, () => !document.getElementById('home').hidden);
    await page.tap('#lista .proyecto[data-id] .mas >> nth=0');
    await page.getByRole('button', { name: /^Duplicar / }).tap();
    await until(page, () => document.querySelectorAll('#lista .proyecto[data-id]').length === 2);
    await page.tap('#lista .proyecto[data-id] .mas >> nth=0');   // (cierra las acciones de la copia)
    let lista = await guardados();
    assert.ok(lista.length === 2 && lista.some(p => p.nombre === 'UMBRAL · COPIA' && p.mini), 'duplicar deja una copia con su miniatura: ' + JSON.stringify(lista));
    await page.locator('#lista .proyecto[data-id]', { hasText: 'UMBRAL · COPIA' }).locator('.mas').tap();
    await page.getByRole('button', { name: /^Renombrar / }).tap();
    await page.fill('#acciones input', 'MI CARTEL'); await page.press('#acciones input', 'Enter');
    await until(page, () => [...document.querySelectorAll('#lista .proyecto[data-id] b')].some(b => b.textContent === 'MI CARTEL'));
    await until(page, async () => (await flipProyectos.lista()).some(p => p.nombre === 'MI CARTEL' && p.nombrado));
    await page.locator('#lista .proyecto[data-id]', { hasText: 'MI CARTEL' }).locator('.mas').tap();
    await page.getByRole('button', { name: /^Borrar / }).tap();
    await until(page, async () => document.querySelectorAll('#lista .proyecto[data-id]').length === 1 && (await flipProyectos.lista()).length === 1);
    const sinDialogo = await page.evaluate(() => [...document.querySelectorAll('#acciones button')].map(b => b.textContent));
    assert.ok(sinDialogo.includes('↶ DESHACER'), 'borrar no pregunta: ofrece deshacer: ' + sinDialogo);
    await page.getByRole('button', { name: 'Deshacer el borrado' }).tap();
    await until(page, async () => document.querySelectorAll('#lista .proyecto[data-id]').length === 2 && (await flipProyectos.lista()).some(p => p.nombre === 'MI CARTEL'));
    step('mis proyectos: se guardan solos, se ven, se retoman, se duplican, se renombran y se borran con deshacer', { tarjeta, proyectos: (await guardados()).map(p => p.nombre) });

    // 7 · El tope: con 50 no se crea otro ni se borra nada solo; se avisa y se pide borrar uno.
    await page.evaluate(async () => { const base = (await flipProyectos.lista())[0]; for (let i = (await flipProyectos.cuenta()); i < flipProyectos.TOPE; i++) await flipProyectos.guarda({ ...base, id: 'relleno-' + i, nombre: 'RELLENO ' + i, nombrado: true, cambiado: base.cambiado - 1000 - i }); });
    const sobra = await page.evaluate(async () => { try { const base = (await flipProyectos.lista())[0]; await flipProyectos.guarda({ ...base, id: 'uno-mas' }); return 'entró'; } catch (e) { return e.codigo; } });
    assert.equal(sobra, 'TOPE', 'el almacén no acepta el 51');
    await page.reload();
    await until(page, () => !document.body.dataset.cargando && !document.getElementById('home').hidden && document.querySelectorAll('#lista .proyecto[data-id]').length === 50);
    const lleno = await page.evaluate(() => ({ cuenta: document.getElementById('tope').textContent, aviso: document.getElementById('tope').classList.contains('lleno') }));
    assert.ok(lleno.cuenta === '50 / 50' && lleno.aviso, 'la cuenta avisa: ' + JSON.stringify(lleno));
    await page.tap('#enBlanco');
    assert.match(await page.evaluate(() => document.getElementById('status').textContent), /50 \/ 50 · BORRA UNO/, 'con el tope, NUEVO pide borrar uno');
    await page.evaluate(() => { inicio.view = 'home'; inicio.word = 'OTRA COSA'; show(); });
    await until(page, () => !document.getElementById('home').hidden);
    await page.tap('#gallery .card >> nth=1');
    await until(page, () => !document.getElementById('home').hidden && /BORRA UNO/.test(document.getElementById('status').textContent));
    const tope = await page.evaluate(async () => ({ estado: document.getElementById('status').textContent, guardados: await flipProyectos.cuenta(), vista: state.view }));
    assert.ok(/50 \/ 50 · BORRA UNO/.test(tope.estado) && tope.guardados === 50 && tope.vista === 'home', 'una propuesta nueva no entra y nada se borra solo: ' + JSON.stringify(tope));
    await page.evaluate(async () => { for (const p of await flipProyectos.lista()) if (p.id.startsWith('relleno-')) { await flipProyectos.borra(p.id); proyectos.delete(p.id); } inicio.word = 'UMBRAL'; show(); });
    step('el tope de 50 avisa y no borra nada solo', { ...lleno, ...tope });

    // 8 · Color libre: por HEX y con el selector a mano, al fondo y a una pieza suelta; el deshacer lo devuelve.
    await page.tap('#lista .proyecto[data-id] .abre >> nth=0');
    await until(page, () => !document.getElementById('editor').hidden && document.getElementById('art').width > 100);
    await page.evaluate(() => { Object.assign(state.doc.style, { layout: 3, finish: 0, motion: 0, effect: 0 }); Dibujo.arrange(state.doc); selected = null; drawRail(); editorDirty = true; });
    const pixel = (x = 4, y = 4) => page.evaluate(([x, y]) => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() => { const d = document.getElementById('art').getContext('2d').getImageData(x, y, 1, 1).data; ok([d[0], d[1], d[2]]); }))), [x, y]);
    const cerca = (a, hex, tol = 3) => { const b = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return a.every((v, i) => Math.abs(v - b[i]) <= tol); };
    const antes = await pixel();
    // (ESTUDIO único: FONDO › LISO y su color fino: tono, luz y HEX)
    await page.tap('#rail [data-k="fondo"]');
    await until(page, () => document.querySelector('#rail [data-k="tab-liso"]')?.getAttribute('aria-selected') === 'true');
    await page.tap('#rail [data-k="fino"]');
    await until(page, () => !!document.querySelector('#mobileTools .colores .sv'));
    await page.fill('.colores .campo-hex', '#12AB34');
    await until(page, () => state.doc.paleta?.[0] === '#12ab34' && state.doc.fondo?.tipo === 'liso');
    const porHex = await pixel();
    assert.ok(cerca(porHex, '#12ab34'), 'el fondo toma el color escrito en HEX: ' + porHex);
    const sv = await page.locator('.colores .sv').boundingBox();
    await page.mouse.move(sv.x + sv.width / 2, sv.y + sv.height / 2); await page.mouse.down();
    await page.mouse.move(sv.x - 30, sv.y - 30, { steps: 4 }); await page.mouse.up();
    const porSelector = await pixel();
    assert.ok(cerca(porSelector, '#ffffff') && (await page.evaluate(() => state.doc.paleta[0])) === '#ffffff', 'arrastrar el selector a la esquina deja el fondo blanco: ' + porSelector);
    await page.tap('#undo');
    await until(page, () => state.doc.paleta?.[0] === '#12ab34');
    assert.ok(cerca(await pixel(), '#12ab34'), 'deshacer devuelve el color de antes');
    await page.tap('#undo');
    await until(page, () => !state.doc.paleta && !state.doc.fondo);
    assert.deepEqual(await pixel(), antes, 'y deshaciendo todo, la pieza vuelve a como estaba');
    // (una pieza con color propio: el título en azul, sin tocar la paleta)
    await page.evaluate(() => { selected = state.doc.objects.find(o => o.role === 'title').id; info(); drawRail(); });
    await page.tap('#rail [data-k="tab-color-color"]');
    await page.tap('#rail [data-k="fino"]');
    await until(page, () => !!document.querySelector('#mobileTools .colores .campo-hex'));
    await page.fill('.colores .campo-hex', '#0000FF');
    await until(page, () => state.doc.objects.find(o => o.role === 'title').color === '#0000ff');
    const azules = await page.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() => { const c = document.getElementById('art'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i] < 30 && d[i + 1] < 30 && d[i + 2] > 220) n++; ok(n); }))));
    assert.ok(azules > 200 && !(await page.evaluate(() => state.doc.paleta)), 'la pieza elegida va en su color propio y la paleta no cambia: ' + azules);
    step('color libre por HEX y por selector, por pieza, con deshacer', { antes, porHex, porSelector, azules });

    // 9 · Fondo con una imagen propia, encuadrada con el dedo; sale igual en la imagen sacada; se puede quitar.
    const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 320; c.height = 240; const k = c.getContext('2d'); k.fillStyle = '#c81e64'; k.fillRect(0, 0, 160, 240); k.fillStyle = '#1e64c8'; k.fillRect(160, 0, 160, 240); return c.toDataURL('image/png').split(',')[1]; });
    await page.evaluate(() => { selected = null; panel = ''; info(); drawRail(); });
    await page.tap('#rail [data-k="fondo"]');
    const elige = page.waitForEvent('filechooser');
    await page.tap('#rail [data-k="tab-foto"]');   // (sin fotos todavía, FOTO abre de una vez el selector)
    await (await elige).setFiles({ name: 'fondo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await until(page, () => state.doc.fondo?.tipo === 'imagen' && !!Dibujo.fotos.get(state.doc.fondo.fotoId) && Banda.encuadrando());
    const conImagen = await pixel();
    assert.ok(cerca(conImagen, '#c81e64', 14), 'la imagen propia es el fondo (lado izquierdo): ' + conImagen);
    const arte = await page.locator('#art').boundingBox();
    await page.mouse.move(arte.x + arte.width * .2, arte.y + arte.height * .5); await page.mouse.down();
    await page.mouse.move(arte.x + arte.width * .9, arte.y + arte.height * .5, { steps: 5 }); await page.mouse.up();
    const movida = await page.evaluate(() => ({ x: state.doc.fondo.x, objetos: state.doc.objects.map(o => o.dx) }));
    assert.ok(movida.x < .5, 'arrastrar sobre la pieza encuadra la imagen (no mueve las letras): ' + JSON.stringify(movida));
    const sacada = await page.evaluate(async () => { const g = await Carrete.make(state.doc, photo, () => {}, false); const f = g.files.find(x => x.blob.type === 'image/png'); const b = await createImageBitmap(f.blob); const c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const k = c.getContext('2d'); k.drawImage(b, 0, 0); return [...k.getImageData(6, 6, 1, 1).data.slice(0, 3)]; });
    assert.ok(cerca(sacada, '#c81e64', 14), 'la imagen sacada lleva el mismo fondo: ' + sacada);
    const guardado = await page.evaluate(async () => { await persiste(); const p = await flipProyectos.lee(state.id); return { tipo: p.doc.fondo?.tipo, foto: !!(await flipProyectos.foto(p.doc.fondo?.fotoId)) }; });
    assert.deepEqual(guardado, { tipo: 'imagen', foto: true }, 'el fondo se guarda con el proyecto (la imagen como Blob)');
    await page.tap('#rail [data-k="tab-original"]');
    await page.tap('#rail [data-k="op-orig"]');   // (ORIGINAL: el fondo del acomodo; la imagen se quita)
    await until(page, () => !state.doc.fondo);
    step('fondo con imagen propia, encuadre, salida y quitar', { conImagen, sacada, x: +movida.x.toFixed(3) });

    // 10 · El borrador de antes (uno solo, fotos en texto) pasa a proyectos sin perder nada y se dibuja igual.
    const viejo = await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 60; c.height = 40; const k = c.getContext('2d'); k.fillStyle = '#336699'; k.fillRect(0, 0, 60, 40); k.fillStyle = '#f0e0c0'; k.fillRect(30, 0, 30, 40);
      const src = c.toDataURL('image/jpeg', .9), im = new Image(); im.src = src; await im.decode();
      const meta = Entrada.photo(im), prev = state; state = { ...inicio, word: 'VIEJO · 12 DIC · FORO SOL', meta }; const d = create(4); d.sourceWord = state.word; state = prev;
      return { v: 2, photos: [src], now: { word: 'VIEJO · 12 DIC · FORO SOL', photo: 0, meta, view: 'editor', doc: d, pick: 4, versions: [], pos: 0, library: {} }, past: [], future: [] };
    });
    const otro = await browser.newContext({ ...PIXEL, serviceWorkers: 'block' });
    const nueva = await otro.newPage();
    nueva.on('pageerror', error => errors.push('migración: ' + String(error)));
    await nueva.goto(origin + '/manifest.json');
    await nueva.evaluate(v => localStorage.setItem('flip.estudio2.borrador', JSON.stringify(v)), viejo);
    await nueva.goto(origin + '/estudio2/');
    await until(nueva, () => !document.body.dataset.cargando && !document.getElementById('editor').hidden && document.getElementById('art').width > 100);
    const migrado = await nueva.evaluate(async (v) => {
      const lista = await flipProyectos.lista(), p = lista[0];
      const firma = d => { const c = document.createElement('canvas'); c.width = 216; c.height = 270; Dibujo.draw(c, d, null, 0); const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 7; for (let i = 0; i < px.length; i += 4 * 7) h = (Math.imul(h, 31) + px[i] * 3 + px[i + 1] * 5 + px[i + 2] * 7) >>> 0; return h; };
      const sinCampos = v.now.doc, conCampos = { ...sinCampos, paleta: Dibujo.paletteOf(sinCampos).slice(1), fondo: null };
      return { n: lista.length, nombre: p.nombre, foto: (await flipProyectos.foto(p.fotoId))?.type, borrador: localStorage.getItem('flip.estudio2.borrador'), abierto: state.id === p.id, titulo: document.getElementById('docTitle').textContent,
        igual: firma(p.doc) === firma(sinCampos), propiaIgual: firma(conCampos) === firma(sinCampos), lugar: state.doc.objects.find(o => o.role === 'place').text };
    }, viejo);
    assert.ok(migrado.n === 1 && migrado.nombre === 'VIEJO' && migrado.foto === 'image/jpeg' && migrado.borrador === null && migrado.abierto && migrado.titulo === 'VIEJO' && migrado.lugar === 'FORO SOL', 'el borrador viejo es el primer proyecto, con su foto como Blob y abierto donde estaba: ' + JSON.stringify(migrado));
    assert.ok(migrado.igual && migrado.propiaIgual, 'un proyecto sin los campos nuevos se dibuja igual que antes: ' + JSON.stringify(migrado));
    await otro.close();
    step('el borrador de antes pasa a proyectos y se dibuja igual', migrado);

    assert.deepEqual(errors, [], 'sin errores de página: ' + errors.join(' | '));
    console.log('PASS · ESTUDIO · IDENTIDAD dentro de la app');
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
