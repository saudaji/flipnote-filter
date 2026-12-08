// IDENTIDAD LIBRE (docs/estudio2: lienzo.js, gestos.js, riel.js, pila.js): la pieza como un lienzo de capas que se
// maneja con los dedos. Con el teléfono (395 × 741, toques de verdad por CDP) y con ratón (1280 × 800):
//   1 · EN BLANCO va primero y abre un lienzo vacío grande; un toque en vacío escribe un texto ahí, viéndolo
//   2 · un dedo lo mueve (con imanes y guías solo durante el gesto, sin rehacer la pieza: se transforma lo dibujado)
//   3 · dos dedos en cualquier parte lo escalan y lo giran
//   4 · arrastrarlo al bote lo borra; DESHACER lo devuelve
//   5 · FORMA e IMAGEN agregan su capa al centro, elegida, cada una con su tira
//   6 · CAPAS: la pila se reordena con la asa, el ojo oculta
//   7 · cerrar y reabrir el proyecto: sale igual; un proyecto de antes abre sin cambiar ni un dato ni un punto
//   8 · en una plantilla, mover una capa no mueve a las demás
//   9 · la salida a imagen lleva las capas libres
//  10 · con ratón: asas de escala y de giro, rueda, flechas, Supr, ⌘Z, ⌘D
//   node tests/identidad-libre.cjs [carpeta-de-capturas]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { launch, PIXEL } = require('./lib/harness.cjs');

const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const capturas = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (capturas) fs.mkdirSync(capturas, { recursive: true });
const hechas = [];
async function captura(page, nombre) {
  if (!capturas) return;
  const archivo = path.join(capturas, nombre + '.jpg');
  await page.screenshot({ path: archivo, type: 'jpeg', quality: 72 });
  hechas.push(archivo);
}
function serve(root) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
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
async function until(page, fn, arg, timeout = 15000) {
  const began = Date.now();
  for (;;) {
    try { const value = await page.evaluate(fn, arg); if (value) return value; } catch (_) {}
    if (Date.now() - began > timeout) throw new Error('no se cumple a tiempo: ' + String(fn).slice(0, 140));
    await page.waitForTimeout(120);
  }
}
// Lo que se mide en la página: la capa (por id o la elegida) en px de pantalla y en fracciones.
const CAJA = `(id) => {
  const o = id ? state.doc.objects.find(x => x.id === id) : object(); if (!o) return null;
  const r = art.getBoundingClientRect(), k = r.width / art.width, b = Lienzo.caja(o, state.doc, art.width, art.height);
  return { id: o.id, x: r.left + b.x * k, y: r.top + b.y * k, w: b.width * k, h: b.height * k, ang: b.angle, k, fx: b.x / art.width, fy: b.y / art.height };
}`;
const caja = (page, id) => page.evaluate(([F, id]) => (0, eval)(F)(id), [CAJA, id || null]);
// Una firma de lo que se ve en el lienzo (todos los píxeles).
const firma = page => page.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() => {
  const c = document.getElementById('art'), px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 2166136261 >>> 0;
  for (let i = 0; i < px.length; i += 3) h = Math.imul(h ^ px[i], 16777619) >>> 0; ok(h);
}))));

async function telefono(browser, origin, errors) {
  const context = await browser.newContext({ ...PIXEL, acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push('tel: ' + String(e)));
  const cdp = await context.newCDPSession(page);
  const dedos = async (cuadros, { antes = null } = {}) => {   // cuadros = [[[x, y], …], …]; antes(): justo antes de soltar
    const tp = p => p.map((q, k) => ({ x: q[0], y: q[1], id: k + 1 }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(cuadros[0]).slice(0, 1) });
    if (cuadros[0].length > 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(cuadros[0]) });
    for (const p of cuadros.slice(1)) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(p) }); await page.waitForTimeout(20); }
    let dicho = null; if (antes) { await page.waitForTimeout(80); dicho = await antes(); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(250);
    return dicho;
  };
  const toca = async (x, y) => { await page.touchscreen.tap(x, y); await page.waitForTimeout(250); };
  const tecla = async sel => { const b = await page.locator(sel).first().boundingBox(); assert.ok(b, 'a la vista: ' + sel); await toca(b.x + b.width / 2, b.y + b.height / 2); };

  await page.goto(origin + '/estudio2/');
  await until(page, () => !document.body.dataset.cargando && !document.getElementById('home').hidden);
  // 1 · EN BLANCO
  const blanco = await page.locator('#enBlanco').boundingBox();
  const primero = await page.evaluate(() => { const a = document.getElementById('enBlanco').getBoundingClientRect(), g = document.getElementById('gallery').getBoundingClientRect(); return a.bottom <= g.top; });
  assert.ok(blanco.height >= 44 && primero, 'EN BLANCO va primero, antes de las plantillas: ' + JSON.stringify(blanco));
  await tecla('#enBlanco');
  await until(page, () => state.view === 'editor' && state.doc.objects.length === 0 && art.width > 100);
  const medida = await page.evaluate(() => {
    const r = el => el.getBoundingClientRect(), a = r(art);
    const chicas = [...document.querySelectorAll('#editor button')].filter(b => b.offsetParent && (r(b).height < 44 || r(b).width < 44)).map(b => b.textContent + ':' + Math.round(r(b).width) + 'x' + Math.round(r(b).height));
    return { w: Math.round(a.width), h: Math.round(a.height), chicas, riel: [...document.querySelectorAll('#riel button')].map(b => b.textContent), desborda: document.documentElement.scrollWidth > innerWidth + 1, sobre: !!document.querySelector('#capaUI *') };
  });
  assert.ok(medida.w >= 330 && medida.h >= 410, 'en el teléfono el lienzo manda: ' + JSON.stringify(medida));
  assert.deepEqual(medida.chicas, [], 'toques de 44 px o más');
  assert.deepEqual(medida.riel, ['TEXTO', 'FORMA', 'IMAGEN', 'FONDO', 'CAPAS'], 'el riel: TEXTO · FORMA · IMAGEN · FONDO · CAPAS (sin módulo de trazo no hay PINCEL)');
  assert.ok(!medida.sobre && !medida.desborda, 'nada encima de la imagen sin capa elegida');
  await captura(page, 'tel-01-en-blanco');
  const r0 = await page.evaluate(() => { const r = art.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await toca(r0.x + r0.w * .5, r0.y + r0.h * .4);
  await until(page, () => writing && document.activeElement?.id === 'escritura' && state.doc.objects.length === 1);
  await page.keyboard.type('HOLA');
  await until(page, () => state.doc.objects[0].texto === 'HOLA');
  const escrito = await page.evaluate(() => ({ tipo: state.doc.objects[0].tipo, y: +state.doc.objects[0].y.toFixed(2), titulo: document.getElementById('docTitle').textContent, riel: getComputedStyle(document.getElementById('riel')).display }));
  assert.ok(escrito.tipo === 'texto' && Math.abs(escrito.y - .4) < .02 && escrito.titulo === 'HOLA', 'el toque en vacío escribe ahí mismo y se ve en su lugar: ' + JSON.stringify(escrito));
  assert.equal(escrito.riel, 'none', 'escribiendo, el riel se quita y el lienzo crece');
  await captura(page, 'tel-02-escribiendo');
  await tecla('#rail [data-k=listo]');
  await until(page, () => !writing && selected === state.doc.objects[0].id);
  await captura(page, 'tel-03-capa-elegida');
  step('EN BLANCO primero; un toque en vacío escribe ahí mismo', { lienzo: medida.w + '×' + medida.h, ...escrito });

  // 2 · Un dedo mueve; imanes y guías solo durante el gesto; la pieza no se rehace mientras tanto.
  let b = await caja(page);
  const destino = { x: r0.x + r0.w * .5 + 2, y: b.y - 90 };   // (2 px del centro: el imán lo pega y se ve la guía)
  const ruta = [[[b.x, b.y]]]; for (let s = 1; s <= 10; s++) ruta.push([[b.x + (destino.x - b.x) * s / 10, b.y + (destino.y - b.y) * s / 10]]);
  const enMedio = await dedos(ruta, { antes: async () => { await captura(page, 'tel-04-arrastrando-guias'); return page.evaluate(() => ({ ...Gestos.estado(), guias: document.querySelectorAll('#capaUI .guia').length, bote: !document.getElementById('bote').hidden })); } });
  const b2 = await caja(page);
  assert.ok(enMedio.partes && enMedio.guias >= 1 && enMedio.bote, 'durante el gesto: lo dibujado se transforma, con guías y el bote a la vista: ' + JSON.stringify(enMedio));
  assert.ok(Math.abs(b2.fx - .5) < .002 && Math.abs(b2.y - destino.y) < 6, 'un dedo la mueve y el imán la pega al centro: ' + JSON.stringify(b2));
  const despues = await page.evaluate(() => ({ guias: document.querySelectorAll('#capaUI .guia').length, bote: !document.getElementById('bote').hidden, partes: Gestos.estado().partes }));
  assert.deepEqual(despues, { guias: 0, bote: false, partes: false }, 'al soltar no queda nada del gesto');
  step('un dedo la mueve con imán y guía; al soltar no queda nada encima', { de: [Math.round(b.x), Math.round(b.y)], a: [Math.round(b2.x), Math.round(b2.y)] });

  // 3 · Dos dedos en cualquier parte (lejos de la capa) escalan y giran la elegida.
  b = await caja(page);
  const e0 = await page.evaluate(() => object().escala), m = { x: r0.x + r0.w * .5, y: r0.y + r0.h * .78 }, rot = Math.PI / 6;
  const pinza = []; for (let s = 0; s <= 10; s++) { const rr = 40 + 40 * s / 10, a = rot * s / 10; pinza.push([[m.x - rr * Math.cos(a), m.y - rr * Math.sin(a)], [m.x + rr * Math.cos(a), m.y + rr * Math.sin(a)]]); }
  await dedos(pinza);
  const e1 = await page.evaluate(() => ({ escala: object().escala, giro: object().giro }));
  assert.ok(Math.abs(e1.escala / e0 - 2) < .15 && Math.abs(e1.giro - rot) < .05, 'dos dedos lejos de la capa la escalan al doble y la giran 30°: ' + JSON.stringify(e1));
  step('dos dedos en cualquier parte escalan y giran la elegida', { escala: +(e1.escala / e0).toFixed(2), giro: +(e1.giro * 180 / Math.PI).toFixed(1) });

  // 4 · Al bote: se borra; DESHACER la devuelve.
  b = await caja(page);
  const st = await page.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - 40 }; });
  const alBote = [[[b.x, b.y]]]; for (let s = 1; s <= 12; s++) alBote.push([[b.x + (st.x - b.x) * s / 12, b.y + (st.y - b.y) * s / 12]]);
  const sobre = await dedos(alBote, { antes: async () => { await captura(page, 'tel-05-bote'); return page.evaluate(() => document.getElementById('bote').classList.contains('encima')); } });
  assert.ok(sobre, 'el bote se marca con la capa encima');
  await until(page, () => state.doc.objects.length === 0 && !selected);
  await tecla('#undo');
  await until(page, () => state.doc.objects.length === 1 && state.doc.objects[0].texto === 'HOLA');
  step('arrastrarla al bote la borra; DESHACER la devuelve');

  // 5 · FORMA e IMAGEN, al centro y elegidas, con su tira.
  await page.evaluate(() => { selected = state.doc.objects[0].id; info(); drawRail(); });
  await page.waitForTimeout(200);
  const tiraTexto = await page.evaluate(() => [...document.querySelectorAll('#rail button')].map(x => x.dataset.k));
  await captura(page, 'tel-06-tira-texto');
  await tecla('#riel [data-k=forma]');
  await until(page, () => state.doc.objects.length === 2 && object()?.tipo === 'forma');
  const tiraForma = await page.evaluate(() => [...document.querySelectorAll('#rail button')].map(x => x.dataset.k));
  const forma = await page.evaluate(() => ({ x: object().x, y: object().y }));
  await captura(page, 'tel-07-tira-forma');
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 200; const k = c.getContext('2d'); k.fillStyle = '#1e64c8'; k.fillRect(0, 0, 300, 200); k.fillStyle = '#f0c020'; k.beginPath(); k.arc(150, 100, 60, 0, 7); k.fill(); return c.toDataURL('image/png').split(',')[1]; });
  const elige = page.waitForEvent('filechooser');
  await tecla('#riel [data-k=imagen]');
  await (await elige).setFiles({ name: 'imagen.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await until(page, () => state.doc.objects.length === 3 && object()?.tipo === 'imagen' && !!Dibujo.imagen(object().fotoId));
  const tiraImagen = await page.evaluate(() => [...document.querySelectorAll('#rail button')].map(x => x.dataset.k));
  await page.waitForTimeout(250);
  await captura(page, 'tel-08-tira-imagen');
  assert.ok(Math.abs(forma.x - .5) < 1e-9 && Math.abs(forma.y - .5) < 1e-9, 'la forma aparece al centro');
  assert.ok(tiraTexto.includes('letra') && tiraTexto.includes('efecto') && !tiraTexto.includes('figura'), 'la tira del texto: ' + tiraTexto);
  assert.ok(tiraForma.includes('figura') && tiraForma.includes('contorno') && !tiraForma.includes('letra'), 'la tira de la forma: ' + tiraForma);
  assert.ok(!tiraImagen.includes('letra') && !tiraImagen.includes('figura') && tiraImagen.includes('opacidad') && tiraImagen.includes('candado'), 'la tira de la imagen: ' + tiraImagen);
  // (un cambio de la tira en vivo: OPACIDAD a la mitad)
  await tecla('#rail [data-k=opacidad]');
  await page.locator('.opacidad input').evaluate(e => { e.value = '50'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  await until(page, () => object().opacidad === .5);
  step('FORMA e IMAGEN agregan su capa al centro, elegida; cada tipo con su tira', { texto: tiraTexto.length, forma: tiraForma.length, imagen: tiraImagen.length });

  // 6 · CAPAS: reordenar con la asa y ocultar con el ojo.
  await tecla('#riel [data-k=capas]');
  await until(page, () => document.querySelectorAll('.pila .capa-fila').length === 4);
  await page.waitForTimeout(300);
  await captura(page, 'tel-09-pila');
  const antesOrden = await page.evaluate(() => state.doc.objects.map(o => o.tipo));
  const asa = await page.locator('.pila .capa-fila .asa').first().boundingBox(), alto = (await page.locator('.pila .capa-fila').first().boundingBox()).height + 4;
  const bajar = [[[asa.x + asa.width / 2, asa.y + asa.height / 2]]]; for (let s = 1; s <= 6; s++) bajar.push([[asa.x + asa.width / 2, asa.y + asa.height / 2 + alto * 1.1 * s / 6]]);
  await dedos(bajar);
  const despuesOrden = await page.evaluate(() => state.doc.objects.map(o => o.tipo));
  assert.deepEqual(despuesOrden, ['texto', 'imagen', 'forma'], 'la asa baja la imagen un lugar: ' + antesOrden + ' → ' + despuesOrden);
  await page.locator('.pila .capa-fila .ojo').last().tap();
  await until(page, () => state.doc.objects[0].oculta === true);
  await page.locator('.pila .capa-fila .ojo').last().tap();
  await until(page, () => !state.doc.objects[0].oculta);
  step('CAPAS: la asa reordena y el ojo oculta', { antes: antesOrden, despues: despuesOrden });

  // 7 · Cerrar y reabrir: igual. Y un proyecto de antes abre sin cambiar ni un dato ni un punto.
  await tecla('#riel [data-k=capas]');
  await page.evaluate(() => { selected = null; info(); drawRail(); });
  const id = await page.evaluate(() => state.id), docAntes = await page.evaluate(() => JSON.stringify(state.doc)), vistaAntes = await firma(page);
  await tecla('#back');
  await until(page, () => state.view === 'home');
  await page.reload();
  await until(page, () => !document.body.dataset.cargando && state.view !== 'editor');
  await page.evaluate(i => abreProyecto(i), id);
  await until(page, i => state.view === 'editor' && state.id === i && !!Dibujo.imagen(state.doc.objects.find(o => o.tipo === 'imagen').fotoId), id);
  await page.waitForTimeout(300);
  const docDespues = await page.evaluate(() => JSON.stringify(state.doc)), vistaDespues = await firma(page);
  assert.equal(docDespues, docAntes, 'reabierto, el proyecto trae la pila entera tal cual');
  assert.equal(vistaDespues, vistaAntes, 'y se ve igual, punto por punto');
  const viejo = await page.evaluate(async () => {
    const doc = Dibujo.propuesta('NOCHE · 9 DIC · FORO LUZ', 3); doc.paleta = ['#12ab34', '#fafafa', '#e7442c', '#263fb7', '#dbef81']; doc.fondo = { tipo: 'liso' }; doc.objects[1].color = '#0000ff';
    const ahora = Date.now() - 5000, p = { id: 'viejo-1', v: 1, nombre: 'NOCHE', nombrado: false, creado: ahora, cambiado: ahora, doc, fotoId: null, word: 'NOCHE', meta: null, pick: 3, versions: [], pos: 0, sheet: false, aux: null, uiCategory: null, ui: { mode: 'pal', selected: null, zoom: 1 }, pasado: [], futuro: [], mini: null };
    await flipProyectos.guarda(p); proyectos.set(p.id, p); return JSON.stringify(doc);
  });
  await page.evaluate(() => abreProyecto('viejo-1'));
  await until(page, () => state.id === 'viejo-1' && art.width > 100);
  await page.waitForTimeout(300);
  const abierto = await page.evaluate(() => {   // (el editor y un dibujo suelto, en la misma fase del bucle)
    Gestos.pinta(0); const v = art.getContext('2d').getImageData(0, 0, art.width, art.height).data;
    const c = document.createElement('canvas'); c.width = art.width; c.height = art.height; Dibujo.draw(c, JSON.parse(JSON.stringify(state.doc)), null, 0); const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let dif = 0; for (let i = 0; i < a.length; i++) if (a[i] !== v[i]) dif++; return { doc: JSON.stringify(state.doc), dif };
  });
  assert.equal(abierto.doc, viejo, 'abrir un proyecto de antes no cambia ni un dato');
  assert.equal(abierto.dif, 0, 'y el editor lo pinta igual que su dibujo');
  step('cerrar y reabrir sale igual; un proyecto de antes abre sin cambiar nada', { capas: JSON.parse(docAntes).objects.length });

  // 8 · Una plantilla: mover una capa no mueve a las demás; queda «libre» sin saltar.
  await tecla('#back');
  await until(page, () => state.view === 'home' && document.querySelectorAll('#gallery .card').length === 8);
  await page.locator('#gallery .card').first().tap();
  await until(page, () => state.view === 'editor' && state.doc.objects.some(o => o.role === 'title') && art.width > 100);
  await page.waitForTimeout(300);
  // (con efecto y acabado, y el procesador frenado 4×: lo que cuesta cada cuadro mientras se arrastra, contra rehacer la pieza)
  await page.evaluate(() => { Object.assign(state.doc.style, { effect: 7, finish: 1 }); editorDirty = true; });
  await page.waitForTimeout(400);
  const otrasAntes = await page.evaluate(() => JSON.stringify(state.doc.objects.filter(o => o.role !== 'title')));
  const tituloId = await page.evaluate(() => state.doc.objects.find(o => o.role === 'title').id);
  b = await caja(page, tituloId);
  const sube = [[[b.x, b.y]]]; for (let s = 1; s <= 16; s++) sube.push([[b.x - 30 * s / 16, b.y - 120 * s / 16]]);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => { const p = Gestos.pinta; window.__ms = []; Gestos.pinta = t => { const a = performance.now(); p(t); __ms.push([performance.now() - a, Gestos.estado().partes]); }; });
  await dedos(sube);
  const costo = await page.evaluate(() => { const enGesto = __ms.filter(x => x[1]).map(x => x[0]), entera = []; for (let i = 0; i < 4; i++) { const a = performance.now(); Dibujo.draw(art, state.doc, photo, .1 + i * .2); entera.push(performance.now() - a); } return { cuadros: enGesto.length, maxGesto: +Math.max(...enGesto).toFixed(1), mediaGesto: +(enGesto.reduce((a, b) => a + b, 0) / enGesto.length).toFixed(1), piezaEntera: +(entera.reduce((a, b) => a + b, 0) / 4).toFixed(1), alApoyar: Gestos.estado().alistar, alMover: Gestos.estado().prep }; });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log('  costo por cuadro (CPU 4×, con efecto FLUIR y acabado) · ' + JSON.stringify(costo));
  assert.ok(costo.cuadros >= 4 && costo.maxGesto < 50, 'arrastrar una capa con efecto no pasa de 50 ms por cuadro: ' + JSON.stringify(costo));
  const b3 = await caja(page, tituloId);
  const plantilla = await page.evaluate(() => ({ libre: !!state.doc.objects.find(o => o.role === 'title').libre, otras: JSON.stringify(state.doc.objects.filter(o => o.role !== 'title')) }));
  assert.ok(plantilla.libre && Math.abs(b3.y - (b.y - 120)) < 8, 'la capa de plantilla se mueve como cualquier otra: ' + JSON.stringify({ b, b3 }));
  assert.equal(plantilla.otras, otrasAntes, 'las demás capas no se mueven solas');
  await captura(page, 'tel-10-plantilla-capa-movida');
  step('en una plantilla, mover una capa no mueve a las demás', { y: [Math.round(b.y), Math.round(b3.y)] });

  // 9 · Salida: la imagen lleva las capas libres (una forma roja en una pieza en blanco).
  await tecla('#back');
  await until(page, () => state.view === 'home');
  await tecla('#enBlanco');
  await until(page, () => state.view === 'editor' && state.doc.objects.length === 0);
  await page.evaluate(() => { Riel.agrega(Object.assign(Lienzo.crea('forma', { figura: 'rect', color: '#ff0000' }, state.doc), { x: .25, y: .25, escala: .5 })); });
  await tecla('#out');
  const dicho = await until(page, () => { const s = document.getElementById('status').textContent; return /EN EL CARRETE|NO SE GUARDÓ/.test(s) ? s : null; }, null, 60000);
  assert.match(dicho, /EN EL CARRETE · 1 ARCHIVO/, 'sale la imagen: ' + dicho);
  const salida = await page.evaluate(async () => {
    const lista = await flipCarrete.list(), f = await flipCarrete.get(lista[0].id), bm = await createImageBitmap(f.blob), c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const k = c.getContext('2d'); k.drawImage(bm, 0, 0);
    const en = (x, y) => [...k.getImageData(Math.round(x * c.width), Math.round(y * c.height), 1, 1).data.slice(0, 3)];
    return { w: c.width, h: c.height, forma: en(.25, .25), papel: en(.75, .75) };
  });
  assert.ok(salida.w === 1080 && salida.forma[0] > 240 && salida.forma[1] < 20 && salida.papel[0] > 230, 'la imagen sacada lleva la capa libre en su lugar: ' + JSON.stringify(salida));
  // (y la capa IDENTIDAD de CAPAS en la app, que la dibuja sin fondo sobre otra imagen, también)
  const enCapas = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 500; Dibujo.draw(c, state.doc, null, 0, null, null, { sinFondo: true }); const k = c.getContext('2d'); return { forma: [...k.getImageData(100, 125, 1, 1).data], fuera: k.getImageData(300, 375, 1, 1).data[3] }; });
  assert.ok(enCapas.forma[0] > 240 && enCapas.forma[3] === 255 && enCapas.fuera === 0, 'sin fondo (CAPAS de la app) la capa libre se dibuja y lo demás queda transparente: ' + JSON.stringify(enCapas));
  step('la salida a imagen (y la capa de CAPAS) llevan las capas libres', { ...salida, enCapas });
  await context.close();
}

async function escritorio(browser, origin, errors) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push('compu: ' + String(e)));
  const mouse = page.mouse;
  const arrastra = async (de, a, pasos = 8, antes = null) => { await mouse.move(de.x, de.y); await mouse.down(); for (let s = 1; s <= pasos; s++) await mouse.move(de.x + (a.x - de.x) * s / pasos, de.y + (a.y - de.y) * s / pasos); let d = null; if (antes) d = await antes(); await mouse.up(); await page.waitForTimeout(200); return d; };
  await page.goto(origin + '/estudio2/');
  await until(page, () => !document.body.dataset.cargando && !document.getElementById('home').hidden);
  await page.click('#enBlanco');
  await until(page, () => state.view === 'editor' && art.width > 100);
  await page.waitForTimeout(200);
  await captura(page, 'compu-01-en-blanco');
  const r0 = await page.evaluate(() => { const r = art.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.mouse.click(r0.x + r0.w * .5, r0.y + r0.h * .5);
  await until(page, () => writing && state.doc.objects.length === 1);
  await page.keyboard.type('COMPU');
  await captura(page, 'compu-02-escribiendo');
  await page.keyboard.press('Escape');
  await until(page, () => !writing && state.doc.objects[0].texto === 'COMPU');
  await page.waitForTimeout(150);
  const asas = await page.evaluate(() => document.querySelectorAll('#capaUI .asa').length);
  assert.equal(asas, 5, 'con ratón, la elegida trae cuatro asas de escala y una de giro');
  await captura(page, 'compu-03-capa-elegida');
  // asa de escala (esquina de abajo a la derecha), asa de giro, rueda, flechas
  let b = await caja(page);
  const e0 = await page.evaluate(() => object().escala);
  const esquina = { x: b.x + b.w / 2 + 4, y: b.y + b.h / 2 + 4 };
  await arrastra(esquina, { x: b.x + (esquina.x - b.x) * 1.5, y: b.y + (esquina.y - b.y) * 1.5 });
  const e1 = await page.evaluate(() => object().escala);
  assert.ok(Math.abs(e1 / e0 - 1.5) < .08, 'la asa de la esquina escala: ' + e0 + ' → ' + e1);
  b = await caja(page);
  const knob = { x: b.x, y: b.y - b.h / 2 - 4 - 26 };
  const g1 = await arrastra(knob, { x: b.x + 120, y: b.y }, 10, async () => { await captura(page, 'compu-04-girando'); return null; });
  const giro = await page.evaluate(() => object().giro);
  assert.ok(Math.abs(giro - Math.PI / 2) < .02, 'la asa de giro gira (y se pega a 90°): ' + giro);
  b = await caja(page);
  await page.mouse.move(b.x, b.y);
  await page.mouse.wheel(0, -100); await page.waitForTimeout(80); await page.mouse.wheel(0, -100); await page.waitForTimeout(350);
  const e2 = await page.evaluate(() => object().escala);
  assert.ok(e2 > e1 * 1.05, 'la rueda sobre la elegida la escala: ' + e1 + ' → ' + e2);
  const x0 = await page.evaluate(() => object().x);
  await page.keyboard.press('Shift+ArrowRight');
  const x1 = await page.evaluate(() => object().x);
  assert.ok(Math.abs((x1 - x0) * r0.w - 10) < .6, 'Mayús + flecha mueve 10 px: ' + (x1 - x0) * r0.w);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+d' : 'Control+d');
  await until(page, () => state.doc.objects.length === 2);
  // arrastrar con guías, a la vista
  b = await caja(page);
  await arrastra({ x: b.x, y: b.y }, { x: r0.x + r0.w / 2 + 3, y: b.y + 60 }, 10, async () => { await captura(page, 'compu-05-arrastrando-guias'); return null; });
  await page.keyboard.press('Delete');
  await until(page, () => state.doc.objects.length === 1);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await until(page, () => state.doc.objects.length === 2);
  step('con ratón: asas de escala y de giro, rueda, flechas, ⌘D, Supr y ⌘Z', { escala: [+e0.toFixed(2), +e1.toFixed(2), +e2.toFixed(2)], giro: +(giro * 180 / Math.PI).toFixed(1) });
  await page.click('#riel [data-k=forma]');
  await until(page, () => object()?.tipo === 'forma');
  await page.click('#rail [data-k=figura]');
  await page.waitForTimeout(200);
  await captura(page, 'compu-06-tira-forma');
  await page.click('#riel [data-k=capas]');
  await until(page, () => document.querySelectorAll('#deskPanel .pila .capa-fila').length >= 4);
  await page.waitForTimeout(300);
  await captura(page, 'compu-07-pila');
  // una plantilla con una capa movida
  await page.click('#back');
  await until(page, () => state.view === 'home' && document.querySelectorAll('#gallery .card').length === 8);
  await page.locator('#gallery .card').nth(2).click();
  await until(page, () => state.view === 'editor' && state.doc.objects.some(o => o.role === 'title') && art.width > 100);
  await page.waitForTimeout(300);
  b = await caja(page, await page.evaluate(() => state.doc.objects.find(o => o.role === 'title').id));
  await arrastra({ x: b.x, y: b.y }, { x: b.x + 40, y: b.y - 140 });
  await page.waitForTimeout(250);
  await captura(page, 'compu-08-plantilla-capa-movida');
  step('con ratón: tira de la forma, CAPAS y una plantilla con una capa movida');
  await context.close();
}

// La hoja de contacto de las capturas (si se pidieron).
async function hoja(browser) {
  if (!capturas || !hechas.length) return;
  const page = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
  const imgs = hechas.map(f => ({ n: path.basename(f, '.jpg'), b: fs.readFileSync(f).toString('base64') }));
  const jpg = await page.evaluate(async imgs => {
    const bms = await Promise.all(imgs.map(async x => ({ n: x.n, bm: await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + x.b)).blob()) })));
    const tel = bms.filter(x => x.n.startsWith('tel')), comp = bms.filter(x => !x.n.startsWith('tel'));
    const tw = 230, th = Math.round(tw * 741 / 395), cw = 470, ch = Math.round(cw * 800 / 1280), pad = 10, top = 22;
    const filasT = Math.ceil(tel.length / 6), filasC = Math.ceil(comp.length / 3);
    const c = document.createElement('canvas'); c.width = pad + 6 * (tw + pad); c.height = pad + filasT * (th + top + pad) + filasC * (ch + top + pad);
    const k = c.getContext('2d'); k.fillStyle = '#171b12'; k.fillRect(0, 0, c.width, c.height); k.font = '600 13px system-ui'; k.fillStyle = '#f3eedd';
    tel.forEach((x, i) => { const X = pad + (i % 6) * (tw + pad), Y = pad + Math.floor(i / 6) * (th + top + pad); k.fillText(x.n, X, Y + 14); k.drawImage(x.bm, X, Y + top, tw, th); });
    const y0 = pad + filasT * (th + top + pad);
    comp.forEach((x, i) => { const X = pad + (i % 3) * (cw + pad), Y = y0 + Math.floor(i / 3) * (ch + top + pad); k.fillText(x.n, X, Y + 14); k.drawImage(x.bm, X, Y + top, cw, ch); });
    const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .78));
    return [...new Uint8Array(await b.arrayBuffer())];
  }, imgs);
  fs.writeFileSync(path.join(capturas, 'hoja-libre.jpg'), Buffer.from(jpg));
}

async function main() {
  const server = await serve(path.join(__dirname, '..', 'docs'));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await launch();
  const errors = [];
  try {
    await telefono(browser, origin, errors);
    await escritorio(browser, origin, errors);
    await hoja(browser);
    assert.deepEqual(errors, [], 'sin errores de página: ' + errors.join(' | '));
    console.log('PASS · IDENTIDAD LIBRE: el lienzo de capas');
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
