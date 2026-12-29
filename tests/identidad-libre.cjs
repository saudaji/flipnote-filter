// IDENTIDAD LIBRE (docs/estudio2: lienzo.js, gestos.js, riel.js, pila.js): la pieza como un lienzo de capas que se
// maneja con los dedos, tan fácil como las historias. Con el teléfono (395 × 741, toques de verdad por CDP) y con ratón
// (1280 × 800):
//   1 · el lienzo manda: dos filas de mandos como mucho (nada elegido y con una capa elegida), la pieza 4:5 a todo el
//       ancho menos 8 px por lado y ≥ 70 % del alto libre, la 9:16 a todo el alto libre; toda tecla visible ≥ 44 px
//   2 · EN BLANCO primero; un toque en vacío escribe ahí (el foco en el mismo toque); dos renglones con Intro; tocar
//       pone el cursor donde se toca; doble toque elige una palabra; con el teclado abierto solo LISTO y la
//       alineación, y el renglón queda a la vista; un texto vacío se quita sin paso de deshacer
//   3 · un dedo mueve (imanes y guías solo durante el gesto, sin rehacer la pieza); dos dedos en cualquier parte
//       escalan y giran; el bote aparece en la mitad de abajo, la capa se encoge al acercarse, borra y DESHACER la
//       devuelve
//   4 · PEGATINA y FOTO al centro con sus pestañas; CAPAS: la asa reordena (las demás abren lugar), el ojo oculta, doble
//       toque renombra; una hoja deja la pieza ≥ 47 % del alto y tocar la pieza la cierra
//   5 · plantilla: un adorno es su propia capa (se elige en CAPAS, se mueve, se oculta) y una letra propia vale solo
//       para su capa; las demás no se mueven solas
//   6 · proyecto: renombrar en la barra; cerrar y reabrir sale igual; uno de antes abre sin cambiar nada
//   7 · SACAR de un toque; la imagen lleva las capas libres (y el dibujo sin fondo también)
//   8 · el contrato: un módulo de prueba (PINCEL) agrega sin paso, su toca decide con holgura, DESHACER con la
//       herramienta tomada no deja pasos de más
//   9 · con ratón: asas de escala y de giro, rueda, flechas, Mayús+flechas al escribir, ⌘D, Supr y ⌘Z; el costo de
//       arrastrar una capa con efecto (CPU 4×); FORMATO en la barra
//  10 · el texto (teléfono): FORMATO a un toque (primera del riel a 395 px) y con un paso de deshacer; MOVIMIENTO por
//       capa (la pieza se mueve); CURVA (la caja cambia y deshacer la regresa); VHS y PÍXEL pintan distinto de LISO;
//       GRANO al nacer (sobre una foto > 0, sobre liso 0) que se come la orilla
//  11 · REVELAR y DETRÁS (teléfono): PIEZA › REVELAR da SIN, las 17 películas de la cámara y DSI; un toque revela (un
//       paso de deshacer, se guarda por id); con foto debajo se revela LO PUESTO (la foto lejos del título no cambia) y
//       FOTO TAMBIÉN la pasa también a ella; DESHACER regresa la pieza de antes. DETRÁS en la tira del texto: su fila
//       es la de abajo (✓ LISTO · BORRAR/DEVOLVER · TAMAÑO · ↶ · IMÁN · VER · PUNTA; teclas ≥ 44 px, sin encimados, se
//       desliza si no cabe); el dedo borra la capa donde pinta, al 100 % en el núcleo del trazo aun con IMÁN sobre un
//       fondo sin orilla, y el editor muestra el resultado; la máscara no se mueve al arrastrar la capa; DEVOLVER la
//       restaura; ↶ quita el último trazo; lo que se saca lleva lo tapado; VER tiñe lo tapado y no cambia la salida;
//       dos dedos acercan a 8× (la vista se queda, el lienzo se dibuja a 1080) y un tajo fino (literal, r < 2 u) sale en
//       la salida a 1080 × 1350 y 1080 × 1920; PUNTA sube el pincel 64 px; doble toque con dos dedos regresa; los
//       trazos valen en su orden; una pieza de antes con iman:false sale literal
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
// La capa (por id o la elegida) en px de pantalla y en fracciones.
const CAJA = `(id) => {
  const o = id ? Lienzo.capaPorId(state.doc, id) : object(); if (!o) return null;
  const r = art.getBoundingClientRect(), k = r.width / art.width, b = Lienzo.caja(o, state.doc, art.width, art.height);
  return { id: o.id, x: r.left + b.x * k, y: r.top + b.y * k, w: b.width * k, h: b.height * k, ang: b.angle, k, fx: b.x / art.width, fy: b.y / art.height };
}`;
const caja = (page, id) => page.evaluate(([F, id]) => (0, eval)(F)(id), [CAJA, id || null]);
// Un punto de un renglón de un texto (fila r, borde j) en px de pantalla.
const BORDE = `([id, r, j]) => {
  const o = Lienzo.capaPorId(state.doc, id), R = art.getBoundingClientRect(), k = R.width / art.width;
  const F = o.tipo === 'texto' ? Lienzo.filasDeTexto(o, state.doc, art.width, art.height) : Dibujo.filasDeLetra(o, state.doc, art.width, art.height), f = F.filas[r];
  const x = f.xs[j], c = Math.cos(F.angle), s = Math.sin(F.angle);
  return { x: R.left + (F.x + x * c - f.yc * s) * k, y: R.top + (F.y + x * s + f.yc * c) * k };
}`;
const borde = (page, id, r, j) => page.evaluate(([F, a]) => (0, eval)(F)(a), [BORDE, [id, r, j]]);
// Las filas de mandos que se ven y las teclas visibles más chicas que 44 px (con getBoundingClientRect).
const MANDOS = `() => {
  const vis = el => el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0 && el.childElementCount > 0;
  const filas = ['.barra', '#mobileTools', '#rail'].map(s => document.querySelector(s)).filter(vis).map(el => el.id || el.className);
  const chicas = [...document.querySelectorAll('#editor button, #editor .asa, #editor [role=slider]')].filter(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && b.offsetParent && r.bottom > 0 && r.top < innerHeight; })
    .map(b => { const r = b.getBoundingClientRect(); return { k: b.dataset.k || b.id || b.className || b.textContent, w: Math.round(r.width), h: Math.round(r.height) }; }).filter(x => x.w < 44 || x.h < 44);
  const a = art.getBoundingClientRect(), st = document.getElementById('stage').getBoundingClientRect();
  return { filas, chicas, arte: { w: Math.round(a.width), h: Math.round(a.height), izq: Math.round(a.left), der: Math.round(innerWidth - a.right) }, libre: Math.round(st.height), alto: innerHeight };
}`;
const mandos = page => page.evaluate(F => (0, eval)(F)(), MANDOS);
// (ESTUDIO único) lo que la banda de abajo trae a la vista: sus pestañas y sus teclas
const teclasRail = page => page.evaluate(() => [...document.querySelectorAll('#rail button')].filter(b => b.getClientRects().length).map(b => b.dataset.k));
// (un deslizador ancho de la banda: un toque en el punto de ese valor)
const PUNTO_DESL = `([sel, min, max, v]) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left + 22 + (r.width - 44) * (v - min) / (max - min), y: r.top + r.height / 2 }; }`;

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
  const toca = async (x, y, espera = 250) => { await page.touchscreen.tap(x, y); await page.waitForTimeout(espera); };
  // (la tira de una capa desliza: la tecla se trae a la vista antes de tocarla, como haría el dedo)
  const tecla = async sel => { await page.locator(sel).first().scrollIntoViewIfNeeded(); const b = await page.locator(sel).first().boundingBox(); assert.ok(b, 'a la vista: ' + sel); await toca(b.x + b.width / 2, b.y + b.height / 2); };
  const ruta = (de, a, n = 10) => { const r = [[[de.x, de.y]]]; for (let s = 1; s <= n; s++) r.push([[de.x + (a.x - de.x) * s / n, de.y + (a.y - de.y) * s / n]]); return r; };

  await page.goto(origin + '/estudio2/');
  await until(page, () => !document.body.dataset.cargando && !document.getElementById('home').hidden);
  // 2 · EN BLANCO primero
  const primero = await page.evaluate(() => { const a = document.getElementById('enBlanco').getBoundingClientRect(), g = document.getElementById('gallery').getBoundingClientRect(); return a.height >= 44 && a.bottom <= g.top; });
  assert.ok(primero, 'EN BLANCO va primero, antes de las plantillas');
  await tecla('#enBlanco');
  await until(page, () => state.view === 'editor' && state.doc.objects.length === 0 && art.width > 100);
  await page.waitForTimeout(200);
  // 1 · el lienzo manda
  const nada = await mandos(page);
  assert.deepEqual(nada.filas, ['barra', 'rail'], 'con nada elegido: dos filas de mandos (la barra y el riel): ' + JSON.stringify(nada.filas));
  assert.ok(Math.abs(nada.arte.w - (395 - 16)) <= 1 && Math.abs(nada.arte.izq - 8) <= 1 && Math.abs(nada.arte.der - 8) <= 1, 'la pieza 4:5 a todo el ancho menos 8 px por lado: ' + JSON.stringify(nada.arte));
  assert.ok(nada.arte.h / nada.libre >= .70, 'la pieza ocupa ≥ 70 % del alto libre: ' + nada.arte.h + ' / ' + nada.libre);
  assert.deepEqual(nada.chicas, [], 'toda tecla visible mide 44 px o más: ' + JSON.stringify(nada.chicas));
  const riel = await page.evaluate(() => [...document.querySelectorAll('#rail button')].map(b => b.textContent));
  assert.deepEqual(riel, ['TEXTO', 'PEGATINA', 'FOTO', 'PINCEL', 'FONDO', 'PIEZA'], 'AÑADIR: TEXTO · PEGATINA · FOTO · PINCEL · FONDO · PIEZA: ' + riel);
  const barra = await page.evaluate(() => ({ teclas: [...document.querySelectorAll('.barra button')].map(b => b.id), formato: (() => { const b = document.getElementById('formato'), r = b.getBoundingClientRect(); return b.offsetParent && r.width >= 44 && r.height >= 44 ? b.textContent : null; })(), logo: !!document.querySelector('header img')?.offsetParent, estado: !!document.getElementById('status').offsetParent, capas: [...document.querySelectorAll('#editor button')].filter(b => /CAPAS/.test(b.textContent + ' ' + (b.getAttribute('aria-label') || '')) && b.offsetParent).length }));
  assert.ok(!barra.logo && !barra.estado && barra.capas === 1 && barra.formato === '4:5', 'en el editor: sin logotipo ni línea de estado, FORMATO a un toque en la barra y una sola cosa se llama CAPAS: ' + JSON.stringify(barra));
  await captura(page, 'tel-01-en-blanco');
  const r0 = await page.evaluate(() => { const r = art.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  // (un toque en vacío y LISTO sin escribir: el texto vacío se va sin dejar paso)
  const pasos0 = await page.evaluate(() => previous.length);
  await toca(r0.x + r0.w * .5, r0.y + r0.h * .7);
  await until(page, () => writing && state.doc.objects.length === 1);
  await tecla('#rail [data-k=listo]');
  await until(page, () => !writing && state.doc.objects.length === 0);
  assert.equal(await page.evaluate(() => previous.length), pasos0, 'un texto que quedó vacío se quita sin dejar paso de deshacer');
  // dos renglones, el foco en el mismo toque
  await toca(r0.x + r0.w * .5, r0.y + r0.h * .4, 0);
  const foco = await page.evaluate(() => document.activeElement?.id);
  assert.equal(foco, 'escritura', 'el campo toma el foco dentro del mismo toque');
  await page.keyboard.type('PRIMERO');
  await page.keyboard.press('Enter');
  await page.keyboard.type('DOS');
  await until(page, () => state.doc.objects[0]?.texto === 'PRIMERO\nDOS');
  const id = await page.evaluate(() => state.doc.objects[0].id);
  const escribiendo = await page.evaluate(() => ({ visibles: [...document.querySelectorAll('#editor button')].filter(b => b.offsetParent && b.getBoundingClientRect().height > 0).map(b => b.dataset.k || b.id), cursor: document.querySelectorAll('#capaUI .cursor').length }));
  // (ESTUDIO único: escribiendo, arriba del teclado la fila de LETRA o de COLOR y abajo LETRA · COLOR · alineación · ✓)
  assert.ok(escribiendo.visibles.includes('listo') && escribiendo.visibles.includes('alinea') && escribiendo.visibles.every(k => /^(listo|alinea|tab-letra|tab-color|op-.+)$/.test(k)), 'escribiendo: la barra se va; quedan la letra, el color, la alineación y ✓ LISTO: ' + escribiendo.visibles);
  // tocar en medio del primer renglón: el cursor va ahí
  const medio = await borde(page, id, 0, 3);
  await toca(medio.x, medio.y);
  const cursor = await page.evaluate(() => { const c = document.getElementById('escritura'); return [c.selectionStart, c.selectionEnd, document.querySelectorAll('#capaUI .cursor').length]; });
  assert.ok(cursor[0] === 3 && cursor[1] === 3 && cursor[2] === 1, 'tocar pone el cursor donde se toca (y se ve): ' + cursor);
  await page.keyboard.type('X');
  await until(page, () => state.doc.objects[0].texto === 'PRIXMERO\nDOS');
  await captura(page, 'tel-02-escribiendo-dos-renglones');
  // doble toque en el segundo renglón: la palabra
  const dos = await borde(page, id, 1, 1);
  await toca(dos.x, dos.y, 60); await toca(dos.x, dos.y);
  const palabra = await page.evaluate(() => { const c = document.getElementById('escritura'); return c.value.slice(c.selectionStart, c.selectionEnd); });
  assert.equal(palabra, 'DOS', 'doble toque elige la palabra');
  // el teclado abierto (la ventana se encoge): el renglón sigue a la vista
  await page.setViewportSize({ width: 395, height: 420 });
  await page.waitForTimeout(400);
  const visible = await page.evaluate(() => { const c = document.querySelector('#capaUI .cursor').getBoundingClientRect(); return { abajo: Math.round(c.bottom), alto: innerHeight }; });
  assert.ok(visible.abajo <= visible.alto, 'con el teclado abierto, el renglón queda encima: ' + JSON.stringify(visible));
  await page.setViewportSize({ width: 395, height: 741 });
  await page.waitForTimeout(300);
  await tecla('#rail [data-k=listo]');
  await until(page, () => !writing && selected === state.doc.objects[0].id);
  await page.waitForTimeout(150);
  const una = await mandos(page);
  assert.deepEqual(una.filas, ['barra', 'rail'], 'con una capa elegida: la misma fila de abajo se vuelve su tira: ' + JSON.stringify(una.filas));
  assert.deepEqual(una.chicas, [], 'teclas de la tira ≥ 44 px: ' + JSON.stringify(una.chicas));
  await captura(page, 'tel-03-capa-elegida');
  step('el lienzo manda; escribir como en el teléfono', { pieza: nada.arte.w + '×' + nada.arte.h, altoLibre: nada.libre, pctLibre: Math.round(100 * nada.arte.h / nada.libre), pctPantalla: Math.round(100 * nada.arte.h / nada.alto), cursor, palabra, visible });

  // 3 · Un dedo mueve; imanes y guías solo durante el gesto; en la mitad de arriba no hay bote.
  let b = await caja(page);
  const destino = { x: r0.x + r0.w * .5 + 2, y: b.y - 70 };
  const enMedio = await dedos(ruta(b, destino), { antes: async () => { await captura(page, 'tel-04-arrastrando-guias'); return page.evaluate(() => ({ ...Gestos.estado(), guias: document.querySelectorAll('#capaUI .guia').length, bote: !document.getElementById('bote').hidden })); } });
  const b2 = await caja(page);
  assert.ok(enMedio.partes && enMedio.guias >= 1 && !enMedio.bote, 'durante el gesto: lo dibujado se transforma, con guías, y arriba no hay bote: ' + JSON.stringify(enMedio));
  assert.ok(Math.abs(b2.fx - .5) < .002 && Math.abs(b2.y - destino.y) < 6, 'un dedo la mueve y el imán la pega al centro: ' + JSON.stringify(b2));
  assert.deepEqual(await page.evaluate(() => ({ guias: document.querySelectorAll('#capaUI .guia').length, partes: Gestos.estado().partes })), { guias: 0, partes: false }, 'al soltar no queda nada del gesto');
  // dos dedos lejos de la capa: escala y gira
  const e0 = await page.evaluate(() => object().escala), m = { x: r0.x + r0.w * .5, y: r0.y + r0.h * .82 }, rot = Math.PI / 6;
  const pinza = []; for (let s = 0; s <= 10; s++) { const rr = 40 + 40 * s / 10, a = rot * s / 10; pinza.push([[m.x - rr * Math.cos(a), m.y - rr * Math.sin(a)], [m.x + rr * Math.cos(a), m.y + rr * Math.sin(a)]]); }
  await dedos(pinza);
  const e1 = await page.evaluate(() => ({ escala: object().escala, giro: object().giro }));
  assert.ok(Math.abs(e1.escala / e0 - 2) < .15 && Math.abs(e1.giro - rot) < .05, 'dos dedos lejos de la capa la escalan al doble y la giran 30°: ' + JSON.stringify(e1));
  // al bote: aparece abajo, la capa se encoge al acercarse, borra; DESHACER (del aviso) la devuelve
  b = await caja(page);
  const st = await page.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - 40 }; });
  const cerca = { x: st.x, y: st.y - 90 };
  const vaBote = ruta(b, cerca, 8); for (let s = 1; s <= 6; s++) vaBote.push([[cerca.x, cerca.y + 90 * s / 6]]);
  const sobre = await dedos(vaBote, { antes: async () => { await captura(page, 'tel-05-bote'); return page.evaluate(() => ({ encima: document.getElementById('bote').classList.contains('encima'), encoge: Gestos.estado().gesto?.encoge })); } });
  assert.ok(sobre.encima && sobre.encoge < .5, 'el bote se marca y la capa se encoge al llegar: ' + JSON.stringify(sobre));
  await until(page, () => state.doc.objects.length === 0 && !document.getElementById('aviso').hidden && !!document.getElementById('avisoDeshacer'));
  await tecla('#avisoDeshacer');
  await until(page, () => state.doc.objects.length === 1 && state.doc.objects[0].texto === 'PRIXMERO\nDOS');
  step('un dedo mueve con imán, dos dedos escalan y giran, el bote borra con DESHACER a la mano', { escala: +(e1.escala / e0).toFixed(2), giro: +(e1.giro * 180 / Math.PI).toFixed(1), bote: sobre });

  // 4 · FORMA e IMAGEN, con su tira; CAPAS
  await page.evaluate(() => { selected = state.doc.objects[0].id; info(); drawRail(); editorDirty = true; });
  await page.waitForTimeout(250);
  const tiraTexto = await teclasRail(page);
  const soltarVisible = await page.evaluate(() => !!document.getElementById('soltarCapa').offsetParent);
  await captura(page, 'tel-06-tira-texto');
  await tecla('#soltarCapa');
  // (PEGATINA abre su hoja: un toque en RECTÁNGULO la agrega al centro, elegida)
  await tecla('#rail [data-k=pegatina]');
  await until(page, () => !!document.querySelector('#mobileTools .bj-hoja'));
  await page.locator('#mobileTools .bj-hoja button[aria-label="RECTÁNGULO"]').first().tap();
  await until(page, () => state.doc.objects.length === 2 && object()?.tipo === 'figura' && object().x === .5 && object().y === .5);
  await tecla('#rail [data-k=tab-mandos]');
  const tiraForma = await teclasRail(page);
  await page.waitForTimeout(150);
  await captura(page, 'tel-07-tira-forma');
  await tecla('#soltarCapa');
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 200; const k = c.getContext('2d'); k.fillStyle = '#1e64c8'; k.fillRect(0, 0, 300, 200); k.fillStyle = '#f0c020'; k.beginPath(); k.arc(150, 100, 60, 0, 7); k.fill(); return c.toDataURL('image/png').split(',')[1]; });
  // (FOTO abre su hoja: ELEGIR FOTO toma una del aparato y entra como recorte, al centro y elegida)
  await tecla('#rail [data-k=foto]');
  await until(page, () => !!document.querySelector('#mobileTools .bj-hoja'));
  const elige = page.waitForEvent('filechooser');
  await page.locator('#mobileTools .bj-hoja [data-k=elegir-foto]').first().tap();
  await (await elige).setFiles({ name: 'imagen.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await until(page, () => state.doc.objects.length === 3 && object()?.tipo === 'recorte' && !!Dibujo.imagen(object().fotoId), null, 20000);
  const tabsImagen = await teclasRail(page);
  await tecla('#rail [data-k=tab-mas]');
  const tiraImagen = tabsImagen.concat(await teclasRail(page));
  await page.waitForTimeout(250);
  await captura(page, 'tel-08-tira-imagen');
  assert.ok(soltarVisible && tiraTexto.includes('tab-letra') && tiraTexto.includes('tab-efecto') && !tiraTexto.includes('tab-figura'), 'las pestañas del texto (✓ soltar arriba): ' + tiraTexto);
  assert.ok(tiraForma.includes('mando-relleno') && tiraForma.includes('mando-contorno') && !tiraForma.includes('tab-letra'), 'las pestañas y los mandos de la figura: ' + tiraForma);
  assert.ok(!tiraImagen.includes('tab-letra') && tiraImagen.includes('tab-encuadre') && tiraImagen.includes('opacidad'), 'las pestañas de la imagen (OPACIDAD en MÁS; el CANDADO, en la pila): ' + tiraImagen);
  // OPACIDAD: un deslizador ancho en la fila (un toque en su punto: un paso)
  await tecla('#rail [data-k=opacidad]');
  const pOp = await page.evaluate(([F, a]) => (0, eval)(F)(a), [PUNTO_DESL, ['#rail .deslizador2', 0, 100, 50]]);
  await toca(pOp.x, pOp.y);
  await until(page, () => object().opacidad === .5);
  // una hoja (TODAS las figuras de la foto) deja la pieza ≥ 47 % del alto; tocar la pieza la cierra
  await tecla('#rail [data-k=volver]');
  await tecla('#rail [data-k=tab-figura]');
  await tecla('#rail [data-k=todas]');
  const panel = await page.evaluate(() => { const r = document.getElementById('mobileTools').getBoundingClientRect(), a = art.getBoundingClientRect(); return { alto: Math.round(r.height), abajo: r.bottom <= innerHeight + 1, pieza: +(a.height / innerHeight).toFixed(3) }; });
  assert.ok(panel.abajo && panel.pieza >= .47, 'la hoja va abajo y la pieza sigue ≥ 47 % del alto: ' + JSON.stringify(panel));
  await toca(r0.x + 20, r0.y + 20);
  assert.equal(await page.evaluate(() => panel), '', 'tocar la pieza cierra la hoja');
  // CAPAS: reordenar con la asa (las demás abren lugar), ocultar, renombrar con doble toque
  await tecla('#verCapas');
  await until(page, () => document.querySelectorAll('.pila .capa-fila').length === 4);
  await page.waitForTimeout(300);
  const pila = await mandos(page);
  assert.deepEqual(pila.chicas, [], 'las filas de la pila: ojo, candado y asa de 44 px o más: ' + JSON.stringify(pila.chicas));
  assert.ok(await page.evaluate(() => document.querySelectorAll('.pila .capa-fila .cand').length >= 3), 'cada capa trae su candado en la pila');
  await captura(page, 'tel-09-pila');
  const asa = await page.locator('.pila .capa-fila .asa').first().boundingBox(), alto = (await page.locator('.pila .capa-fila').first().boundingBox()).height + 4;
  const bajar = [[[asa.x + asa.width / 2, asa.y + asa.height / 2]]]; for (let s = 1; s <= 6; s++) bajar.push([[asa.x + asa.width / 2, asa.y + asa.height / 2 + alto * 1.1 * s / 6]]);
  const abren = await dedos(bajar, { antes: () => page.evaluate(() => [...document.querySelectorAll('.pila .capa-fila')].map(f => f.style.transform || '').filter(Boolean).length) });
  const orden = await page.evaluate(() => state.doc.objects.map(o => o.tipo));
  assert.ok(abren >= 2, 'mientras se arrastra, la fila sigue al dedo y la de al lado le abre lugar: ' + abren);
  assert.deepEqual(orden, ['texto', 'recorte', 'figura'], 'la asa baja el recorte un lugar: ' + orden);
  await page.locator('.pila .capa-fila .ojo').last().tap();
  await until(page, () => state.doc.objects[0].oculta === true);
  await page.locator('.pila .capa-fila .ojo').last().tap();
  await until(page, () => !state.doc.objects[0].oculta);
  const nombre = await page.locator('.pila .capa-fila', { hasText: 'ENTERA' }).locator('.nombre').boundingBox();
  await toca(nombre.x + 20, nombre.y + nombre.height / 2, 60); await toca(nombre.x + 20, nombre.y + nombre.height / 2);
  await until(page, () => !!document.querySelector('.pila .nombre-campo'));
  await page.locator('.pila .nombre-campo').fill('MI FOTO'); await page.keyboard.press('Enter');
  await until(page, () => state.doc.objects.some(o => o.tipo === 'recorte' && o.nombre === 'MI FOTO'));
  step('FORMA e IMAGEN con su tira; un panel encima que se cierra al tocar la pieza; CAPAS reordena, oculta y renombra', { panel, abren, orden });

  // 6 · el proyecto: renombrar en la barra; cerrar y reabrir sale igual; uno de antes abre sin cambiar nada
  await tecla('#verCapas');
  await page.evaluate(() => { selected = null; info(); drawRail(); });
  await page.waitForTimeout(150);
  await tecla('#docTitle');
  await page.locator('#nombreDoc').fill('CARTEL LIBRE'); await page.keyboard.press('Enter');
  await until(page, () => proyectos.get(state.id)?.nombre === 'CARTEL LIBRE' && document.getElementById('docTitle').textContent === 'CARTEL LIBRE');
  const idProy = await page.evaluate(() => state.id), docAntes = await page.evaluate(() => JSON.stringify(state.doc));
  await tecla('#back');
  await until(page, () => state.view === 'home');
  await page.reload();
  await until(page, () => !document.body.dataset.cargando && state.view !== 'editor');
  await page.evaluate(i => abreProyecto(i), idProy);
  await until(page, i => state.view === 'editor' && state.id === i && !!Dibujo.imagen(state.doc.objects.find(o => o.tipo === 'recorte').fotoId), idProy);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => JSON.stringify(state.doc)), docAntes, 'reabierto, el proyecto trae la pila entera tal cual');
  assert.equal(await page.evaluate(() => document.getElementById('docTitle').textContent), 'CARTEL LIBRE', 'con su nombre');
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
  step('renombrar en la barra; cerrar y reabrir sale igual; uno de antes abre sin cambiar nada');

  // 5 · una plantilla: un adorno es su propia capa; una letra propia vale solo para su capa; nada se mueve solo
  await page.evaluate(() => { Object.assign(state.doc.style, { layout: 2, edition: 0, effect: 7, finish: 1, motion: 0 }); Dibujo.arrange(state.doc); selected = null; drawRail(); editorDirty = true; });
  await page.waitForTimeout(400);
  const nueve = await page.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return r.height; });
  await tecla('#verCapas');
  await until(page, () => [...document.querySelectorAll('.pila .capa-fila .nombre')].some(n => n.textContent === 'PUNTOS'));
  const filasAdorno = await page.evaluate(() => [...document.querySelectorAll('.pila .capa-fila .nombre')].map(n => n.textContent));
  await page.locator('.pila .capa-fila', { hasText: 'PUNTOS' }).locator('.nombre').tap();
  await until(page, () => selected === 'adorno:puntos');
  await tecla('#verCapas');
  const otrasAntes = await page.evaluate(() => JSON.stringify(state.doc.objects));
  b = await caja(page, 'adorno:puntos');
  await dedos(ruta(b, { x: b.x + 60, y: b.y + 150 }, 8));
  const ad = await page.evaluate(() => ({ o: state.doc.adornos?.puntos, otras: JSON.stringify(state.doc.objects) }));
  assert.ok(ad.o && Math.abs(ad.o.dy) > .1 && ad.otras === otrasAntes, 'el adorno se mueve como cualquier capa y las demás no se mueven solas: ' + JSON.stringify(ad.o));
  await page.waitForTimeout(200);
  await captura(page, 'tel-11-plantilla-adorno-movido');
  // letra propia: el título toma la suya; la pieza no cambia
  const tituloId = await page.evaluate(() => state.doc.objects.find(o => o.role === 'title').id);
  const piezaAntes = await page.evaluate(t => { selected = t; info(); drawRail(); return state.doc.style.font; }, tituloId);
  await tecla('#rail [data-k=tab-letra]');
  await tecla('#rail [data-k=op-2]');
  const letra = await page.evaluate(() => ({ propia: state.doc.objects.find(o => o.role === 'title').font, pieza: state.doc.style.font }));
  assert.ok(letra.propia === 2 && letra.pieza === piezaAntes, 'la letra elegida vale para esa capa y la de la pieza no cambia: ' + JSON.stringify({ ...letra, piezaAntes }));
  await tecla('#soltarCapa');
  // mover el título con el procesador frenado 4×: lo que cuesta cada cuadro
  b = await caja(page, tituloId);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => { const p = Gestos.pinta; window.__ms = []; Gestos.pinta = t => { const a = performance.now(); p(t); __ms.push([performance.now() - a, Gestos.estado().partes]); }; });
  const sube = [[[b.x, b.y]]]; for (let s = 1; s <= 16; s++) sube.push([[b.x - 30 * s / 16, b.y - 100 * s / 16]]);
  await dedos(sube);
  const costo = await page.evaluate(() => { const enGesto = __ms.filter(x => x[1]).map(x => x[0]), entera = []; for (let i = 0; i < 4; i++) { const a = performance.now(); Dibujo.draw(art, state.doc, photo, .1 + i * .2); entera.push(performance.now() - a); } return { cuadros: enGesto.length, maxGesto: +Math.max(...enGesto).toFixed(1), mediaGesto: +(enGesto.reduce((a, b) => a + b, 0) / enGesto.length).toFixed(1), piezaEntera: +(entera.reduce((a, b) => a + b, 0) / 4).toFixed(1), alApoyar: Gestos.estado().alistar }; });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log('  costo por cuadro (CPU 4×, con efecto FLUIR y acabado) · ' + JSON.stringify(costo));
  assert.ok(costo.cuadros >= 4 && costo.maxGesto < 50, 'arrastrar una capa con efecto no pasa de 50 ms por cuadro: ' + JSON.stringify(costo));
  await page.waitForTimeout(250);
  await captura(page, 'tel-10-plantilla-capa-movida');
  step('plantilla: el adorno es su propia capa; la letra propia vale para su capa; nada se mueve solo', { filasAdorno, letra, nueve });

  // 7 · SACAR de un toque; la imagen lleva las capas libres
  if (await page.evaluate(() => !!selected)) await tecla('#soltarCapa');   // (con una capa elegida la cabecera es la suya)
  await tecla('#back');
  await until(page, () => state.view === 'home');
  await tecla('#enBlanco');
  await until(page, () => state.view === 'editor' && state.doc.objects.length === 0);
  await page.evaluate(() => { Riel.agrega(Object.assign(Lienzo.crea('forma', { figura: 'rect', color: '#ff0000' }, state.doc), { x: .25, y: .25, escala: .5 })); selected = null; drawRail(); });
  // (formato 9:16: la pieza usa todo el alto libre)
  await page.evaluate(() => { Riel.formato(1); });
  await page.waitForTimeout(300);
  const historia = await mandos(page);
  assert.ok(Math.abs(historia.arte.h - (historia.libre - 8)) <= 1, 'la pieza 9:16 usa todo el alto libre: ' + JSON.stringify(historia));
  await page.evaluate(() => { Riel.formato(0); });
  await tecla('#out');
  await captura(page, 'tel-12-sacar');
  const dicho = await until(page, () => { const s = document.getElementById('status').textContent; return /EN EL CARRETE|NO SE GUARDÓ/.test(s) ? s : null; }, null, 60000);
  assert.match(dicho, /EN EL CARRETE · 1 ARCHIVO/, 'sale la imagen: ' + dicho);
  const salida = await page.evaluate(async () => {
    const lista = await flipCarrete.list(), f = await flipCarrete.get(lista[0].id), bm = await createImageBitmap(f.blob), c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const k = c.getContext('2d'); k.drawImage(bm, 0, 0);
    const en = (x, y) => [...k.getImageData(Math.round(x * c.width), Math.round(y * c.height), 1, 1).data.slice(0, 3)];
    return { w: c.width, h: c.height, forma: en(.25, .25), papel: en(.75, .75) };
  });
  assert.ok(salida.w === 1080 && salida.forma[0] > 240 && salida.forma[1] < 20 && salida.papel[0] > 230, 'la imagen sacada lleva la capa libre en su lugar: ' + JSON.stringify(salida));
  const enCapas = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 500; Dibujo.draw(c, state.doc, null, 0, null, null, { sinFondo: true }); const k = c.getContext('2d'); return { forma: [...k.getImageData(100, 125, 1, 1).data], fuera: k.getImageData(300, 375, 1, 1).data[3] }; });
  assert.ok(enCapas.forma[0] > 240 && enCapas.forma[3] === 255 && enCapas.fuera === 0, 'sin fondo la capa libre se dibuja y lo demás queda transparente: ' + JSON.stringify(enCapas));
  step('SACAR de un toque; la salida y el dibujo sin fondo llevan las capas libres; la 9:16 usa todo el alto', { historia: historia.arte, libre: historia.libre });

  // 8 · PINCEL (el módulo real): su tecla entre IMAGEN y FONDO, su fila ES la de abajo, TRAMA; un solo DESHACER tras el
  //     primer trazo se lleva trazo y capa (REHACER los devuelve); cada trazo siguiente es un paso; ✓ LISTO al riel
  await page.evaluate(() => { panel = ''; selected = null; drawRail(); });
  await page.waitForTimeout(200);
  const conPincel = await page.evaluate(() => [...document.querySelectorAll('#rail button')].map(b => b.textContent));
  assert.deepEqual(conPincel, ['TEXTO', 'PEGATINA', 'FOTO', 'PINCEL', 'FONDO', 'PIEZA'], 'PINCEL en AÑADIR, entre FOTO y FONDO: ' + conPincel);
  await captura(page, 'tel-13-riel-con-pincel');
  const antes = await page.evaluate(() => ({ pasos: previous.length, capas: state.doc.objects.length }));
  await tecla('#rail [data-k=pincel]');
  const fila = await page.evaluate(() => ({ pasos: previous.length, capas: state.doc.objects.length, tomado: Gestos.tomado(), filas: [...document.querySelectorAll('.barra, #mobileTools, #rail')].filter(e => getComputedStyle(e).display !== 'none' && e.childElementCount && e.getBoundingClientRect().height > 0).length, enFila: !!document.querySelector('#rail .pestanas [data-k=tab-punta]') }));
  assert.ok(fila.pasos === antes.pasos && fila.capas === antes.capas + 1 && fila.tomado && fila.filas === 2 && fila.enFila, 'PINCEL: su banda es la de abajo (la cabecera y la banda) y agregar no deja paso: ' + JSON.stringify(fila));
  assert.deepEqual((await mandos(page)).chicas, [], 'la banda del pincel: teclas de 44 px o más');
  await page.locator('#rail [data-k=op-trama]').tap();
  await until(page, () => document.querySelector('#rail [data-k=op-trama]')?.getAttribute('aria-pressed') === 'true');
  await captura(page, 'tel-15-fila-del-pincel');
  const d0 = { x: r0.x + r0.w * .2, y: r0.y + r0.h * .3 }, d1 = { x: r0.x + r0.w * .8, y: r0.y + r0.h * .5 };
  await dedos(ruta(d0, d1, 14), { antes: () => captura(page, 'tel-14-dibujando-trama') });
  const trazado = await page.evaluate(() => ({ pasos: previous.length, trazos: state.doc.objects.filter(o => o.tipo === 'trazo').map(o => o.trazos.map(t => t.punta)), elegida: selected }));
  assert.ok(trazado.pasos === antes.pasos + 1 && JSON.stringify(trazado.trazos) === '[["trama"]]', 'el primer trazo (TRAMA) da un solo paso: ' + JSON.stringify(trazado));
  // toca: sobre la tinta sí, en la esquina vacía de su caja no
  const toques = await page.evaluate(([a, b]) => {
    const R = art.getBoundingClientRect(), k = art.width / R.width, aL = p => [(p.x - R.left) * k, (p.y - R.top) * k], o = state.doc.objects.find(x => x.tipo === 'trazo');
    const en = p => Lienzo.toca(o, state.doc, art.width, art.height, ...aL(p), 22 * k);
    return { tinta: en({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), vacio: en({ x: a.x, y: b.y + 30 }) };
  }, [d0, d1]);
  assert.ok(toques.tinta && !toques.vacio, 'el toca del trazo decide con la holgura del dedo: ' + JSON.stringify(toques));
  await tecla('#undo');
  const deshecho = await page.evaluate(() => ({ capas: state.doc.objects.map(o => o.tipo), futuro: future.length, tomado: Gestos.tomado(), pasos: previous.length }));
  assert.ok(!deshecho.capas.includes('trazo') && deshecho.futuro === 1 && !deshecho.tomado && deshecho.pasos === antes.pasos, 'un solo DESHACER tras el primer trazo se lleva trazo y capa: ' + JSON.stringify(deshecho));
  await tecla('#redo');
  assert.ok(await page.evaluate(() => state.doc.objects.filter(o => o.tipo === 'trazo').length === 1 && state.doc.objects.find(o => o.tipo === 'trazo').trazos.length === 1), 'REHACER los devuelve');
  // seguir en la misma capa ya movida y girada: el trazo cae bajo el dedo; cada trazo siguiente es un paso
  await page.evaluate(() => { const o = state.doc.objects.find(x => x.tipo === 'trazo'); o.x += .08; o.giro = .4; selected = o.id; info(); drawRail(); editorDirty = true; });
  await page.waitForTimeout(200);
  await tecla('#rail [data-k=seguir]');   // (la capa de trazo elegida: PINCEL › SEGUIR DIBUJANDO)
  const p2 = { x: r0.x + r0.w * .5, y: r0.y + r0.h * .75 }, pasos2 = await page.evaluate(() => previous.length);
  await dedos(ruta(p2, { x: p2.x + 40, y: p2.y + 5 }, 6));
  const segundo = await page.evaluate(([F, p]) => { const o = state.doc.objects.find(x => x.tipo === 'trazo'), R = art.getBoundingClientRect(), k = art.width / R.width; return { trazos: o.trazos.length, pasos: previous.length, bajo: Lienzo.toca(o, state.doc, art.width, art.height, (p.x - R.left) * k, (p.y - R.top) * k, 4 * k) }; }, [null, p2]);
  assert.ok(segundo.trazos === 2 && segundo.pasos === pasos2 + 1 && segundo.bajo, 'en una capa movida y girada el trazo cae bajo el dedo y es un paso: ' + JSON.stringify(segundo));
  await tecla('#rail [data-k=listo]');
  assert.ok(await page.evaluate(() => !Gestos.tomado() && !selected && !!document.querySelector('#rail [data-k=pincel]')), '✓ LISTO regresa a AÑADIR');
  step('PINCEL dentro de la página: su banda es la de abajo, TRAMA, DESHACER/REHACER del primer trazo, capa girada, ✓ LISTO', { toques, deshecho });

  // 9 · BANDEJA (el módulo real): FORMA e IMAGEN como hoja sobre la fila; un toque agrega y cierra; tocar la pieza la
  //     cierra; figura, gráfico, pegatina con texto; FOTO del aparato → recorte → FIGURA y ENCUADRE
  await tecla('#rail [data-k=pegatina]');
  await until(page, () => !!document.querySelector('#mobileTools .bj-hoja'));
  const hojaForma = await page.evaluate(() => { const h = document.getElementById('mobileTools').getBoundingClientRect(), a = art.getBoundingClientRect(); return { pct: +(h.height / innerHeight).toFixed(2), pieza: +(a.height / innerHeight).toFixed(3), abajo: h.bottom <= innerHeight + 1 && h.top >= a.bottom - 1 }; });
  assert.ok(hojaForma.pieza >= .47 && hojaForma.abajo, 'la hoja PEGATINA va abajo de la pieza y la pieza sigue ≥ 47 % del alto: ' + JSON.stringify(hojaForma));
  await page.waitForTimeout(400);
  await captura(page, 'tel-16-bandeja-forma');
  const enPieza = await page.evaluate(() => { const r = art.getBoundingClientRect(); return { x: r.left + 30, y: r.top + 30 }; });
  await toca(enPieza.x, enPieza.y);
  assert.ok(await page.evaluate(() => !document.querySelector('.bj-hoja') && panel === '' && !Gestos.tomado()), 'tocar la pieza cierra la bandeja');
  // (una categoría a la vez: su pestaña y la tecla; lo de la capa son sus pestañas, sus mandos, MÁS y la cabecera)
  const agrega = async (cat, nombre) => {
    if (await page.evaluate(() => !!selected)) await tecla('#soltarCapa');   // (de vuelta a AÑADIR)
    await tecla('#rail [data-k=pegatina]');
    await until(page, () => !!document.querySelector('#mobileTools .bj-hoja'));
    await page.locator('#mobileTools .bj-cat[data-cat=' + cat + ']').tap(); await page.waitForTimeout(200);
    const b = page.locator('#mobileTools .bj-hoja .bj-fila:not(.recientes)').locator('button[aria-label="' + nombre + '"]').first();
    await b.scrollIntoViewIfNeeded(); const r = await b.boundingBox(); await toca(r.x + r.width / 2, r.y + r.height / 2);
    await until(page, () => !document.querySelector('.bj-hoja'));
    const tira = await teclasRail(page), mas = [];
    if (tira.includes('tab-mandos')) { await tecla('#rail [data-k=tab-mandos]'); mas.push(...(await teclasRail(page)).filter(k => /^mando-/.test(k))); }
    await tecla('#rail [data-k=tab-mas]'); mas.push(...(await teclasRail(page)).filter(k => !/^tab-/.test(k)));
    const cabecera = await page.evaluate(() => [...document.querySelectorAll('.barra button')].filter(b => b.offsetParent).map(b => b.id));
    return { tipo: await page.evaluate(() => object()?.tipo), tira: tira.concat(mas), cabecera };
  };
  const figura = await agrega('formas', 'ESTRELLA 5');
  const grafico = await page.evaluate(() => (globalThis.flipGraficos?.lista() || [])[0]?.nombre);
  const gr = await agrega('graficos', grafico);
  const peg = await agrega('rotulos', 'PRECIO')   // (un rótulo: lleva TEXTO y su letra es de casa, no pide ninguna diferida);
  assert.ok(figura.tipo === 'figura' && gr.tipo === 'grafico' && peg.tipo === 'pegatina', 'un toque agrega la capa y cierra: ' + JSON.stringify([figura.tipo, gr.tipo, peg.tipo]));
  const sinRepetir = t => new Set(t).size === t.length;
  assert.ok(figura.tira.includes('tab-color-color') && figura.tira.includes('mando-relleno') && !gr.tira.includes('tab-color-color') && gr.tira.includes('tab-variante') && sinRepetir(figura.tira) && sinRepetir(gr.tira) && gr.tira.includes('opacidad') && ['adelanteCapa', 'atrasCapa', 'duplicarCapa'].every(k => gr.cabecera.includes(k)), 'sus mandos van en sus pestañas junto a los del núcleo (MÁS y la cabecera: orden, duplicar), sin repetirse: ' + JSON.stringify([figura.tira, gr.tira, gr.cabecera]));
  await tecla('#rail [data-k=tab-mandos]');
  await tecla('#rail [data-k=mando-texto]');
  await until(page, () => !!document.querySelector('#rail input[aria-label=TEXTO]'));
  await page.locator('#rail input[aria-label=TEXTO]').fill('HECHO EN CASA');
  await page.locator('#rail button', { hasText: '✓ LISTO' }).tap();
  await until(page, () => object()?.texto === 'HECHO EN CASA' && !document.querySelector('#rail input'));
  await page.evaluate(() => { const o = object(); o.x = .72; o.y = .3; o.escala = .7; editorDirty = true; });
  // FOTO del aparato → recorte
  const fotoPng = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const k = c.getContext('2d'); k.fillStyle = '#1e64c8'; k.fillRect(0, 0, 400, 300); k.fillStyle = '#f0c020'; k.beginPath(); k.arc(200, 150, 90, 0, 7); k.fill(); return c.toDataURL('image/png').split(',')[1]; });
  await page.evaluate(() => { selected = null; drawRail(); });
  await tecla('#rail [data-k=foto]');
  await until(page, () => !!document.querySelector('#mobileTools .bj-hoja'));
  await page.waitForTimeout(300);
  await captura(page, 'tel-17-bandeja-imagen');
  const elige2 = page.waitForEvent('filechooser');
  await page.locator('#mobileTools .bj-hoja [data-k=elegir-foto]').first().tap();
  await (await elige2).setFiles({ name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from(fotoPng, 'base64') });
  await until(page, () => object()?.tipo === 'recorte' && !!Dibujo.imagen(object().fotoId), null, 20000);
  const recorte = await page.evaluate(() => { const o = object(); return { w: o.w, h: o.h, fotoId: o.fotoId, aspecto: +(o.w / o.h).toFixed(3) }; });
  assert.ok(Math.abs(recorte.aspecto - 4 / 3) < .02, 'la FOTO entra con su proporción: ' + JSON.stringify(recorte));
  const enAlmacen = await page.evaluate(async id => !!(await flipProyectos.foto(id)), recorte.fotoId);
  assert.ok(enAlmacen, 'y queda en el almacén «fotos»');
  // FIGURA del recorte (CÍRCULO, en la fila viva con su dibujo) y ENCUADRE: toma los gestos; ✓ LISTO los suelta
  await tecla('#rail [data-k=tab-figura]');
  await tecla('#rail [data-k=op-circulo]');
  await until(page, () => object()?.figura === 'circulo');
  await page.evaluate(() => { const o = object(); o.x = .3; o.y = .78; o.escala = .6; editorDirty = true; });
  await page.waitForTimeout(200);
  await tecla('#rail [data-k=tab-encuadre]');
  await tecla('#rail [data-k=ajustar]');
  await until(page, () => Gestos.tomado() && !!document.querySelector('#rail strong'));
  const enc0 = await page.evaluate(() => JSON.stringify(object().encuadre));
  b = await caja(page);
  await dedos(ruta(b, { x: b.x + 30, y: b.y + 10 }, 6));
  const enc1 = await page.evaluate(() => JSON.stringify(object().encuadre));
  await page.locator('#rail button', { hasText: '✓ LISTO' }).tap();
  assert.ok(enc0 !== enc1 && await page.evaluate(() => !Gestos.tomado()), 'ENCUADRE toma los gestos (mueve la foto en su figura) y ✓ LISTO los suelta: ' + enc0 + ' → ' + enc1);
  // un texto encima: la pieza hecha desde EN BLANCO con texto + trazo + pegatina + recorte
  await page.evaluate(() => { selected = null; drawRail(); });
  await tecla('#rail [data-k=texto]');
  await page.keyboard.type('LIBRE');
  await tecla('#rail [data-k=listo]');
  await page.evaluate(() => { selected = null; info(); drawRail(); editorDirty = true; });
  await page.waitForTimeout(400);
  await captura(page, 'tel-18-pieza-libre');
  await tecla('#verCapas');
  await page.waitForTimeout(500);
  const pilaLibre = await page.evaluate(() => [...document.querySelectorAll('.pila .capa-fila .nombre')].map(n => n.textContent));
  await captura(page, 'tel-19-pieza-libre-pila');
  await tecla('#verCapas');
  // reabrir el proyecto: igual (con su foto); DUPLICAR el proyecto: la copia trae su foto
  const idLibre = await page.evaluate(() => state.id), docLibre = await page.evaluate(() => JSON.stringify(state.doc));
  if (await page.evaluate(() => !!selected)) await tecla('#soltarCapa');
  await tecla('#back');
  await until(page, () => state.view === 'home');
  await page.reload();
  await until(page, () => !document.body.dataset.cargando && state.view !== 'editor');
  await page.evaluate(i => abreProyecto(i), idLibre);
  await until(page, i => state.id === i && state.doc.objects.filter(o => o.fotoId).every(o => !!Dibujo.imagen(o.fotoId)), idLibre);
  assert.equal(await page.evaluate(() => JSON.stringify(state.doc)), docLibre, 'reabierto, trae trazo, figura, gráfico, pegatina, recorte y texto tal cual');
  const copia = await page.evaluate(async i => { const c = await flipProyectos.duplica(i); const p = await flipProyectos.lee(c.id); const r = p.doc.objects.find(o => o.tipo === 'recorte'); return !!(await flipProyectos.foto(r.fotoId)); }, idLibre);
  assert.ok(copia, 'el proyecto duplicado conserva la foto del recorte');
  // salida: imagen, GIF y video (la TRAMA se mueve)
  if (await page.evaluate(() => !!selected)) await tecla('#soltarCapa');
  await tecla('#out');
  const dicho2 = await until(page, () => { const s = document.getElementById('status').textContent; return /EN EL CARRETE|NO SE GUARDÓ/.test(s) ? s : null; }, null, 120000);
  assert.match(dicho2, /EN EL CARRETE · 3 ARCHIVOS/, 'con la TRAMA que se mueve salen imagen, GIF y video: ' + dicho2);
  step('PEGATINA y FOTO dentro de la página: hojas, figura, gráfico, pegatina con texto, FOTO → recorte → FIGURA y ENCUADRE; reabrir, duplicar y salida', { hojaForma, recorte: recorte.aspecto, pila: pilaLibre });
  await context.close();
}

async function escritorio(browser, origin, errors) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push('compu: ' + String(e)));
  const mouse = page.mouse;
  const arrastra = async (de, a, pasos = 8, antes = null) => { await mouse.move(de.x, de.y); await mouse.down(); for (let s = 1; s <= pasos; s++) await mouse.move(de.x + (a.x - de.x) * s / pasos, de.y + (a.y - de.y) * s / pasos); let d = null; if (antes) d = await antes(); await mouse.up(); await page.waitForTimeout(200); return d; };
  const cmd = process.platform === 'darwin' ? 'Meta' : 'Control';
  await page.goto(origin + '/estudio2/');
  await until(page, () => !document.body.dataset.cargando && !document.getElementById('home').hidden);
  await page.click('#enBlanco');
  await until(page, () => state.view === 'editor' && art.width > 100);
  await page.waitForTimeout(200);
  await captura(page, 'compu-01-en-blanco');
  // FORMATO en la barra (en la compu cabe junto al nombre): abre la fila de formatos en la columna
  const fmt = await page.evaluate(() => { const b = document.getElementById('formato').getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), texto: document.getElementById('formato').textContent, enRiel: !!document.querySelector('#rail [data-k=formato]') }; });
  assert.ok(fmt.w >= 44 && fmt.h >= 44 && fmt.texto === '4:5' && !fmt.enRiel, 'FORMATO en la barra de la compu: ' + JSON.stringify(fmt));
  await page.click('#formato');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#deskPanel .rejilla.formatos button')].map(b => b.textContent)), ['CARTEL 4:5', 'HISTORIA 9:16', 'CUADRADO 1:1', 'PORTADA 16:9'], 'los formatos, dibujados (sin AVATAR en una pieza sin plantilla)');
  await page.click('#formato');
  const r0 = await page.evaluate(() => { const r = art.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.mouse.click(r0.x + r0.w * .5, r0.y + r0.h * .5);
  await until(page, () => writing && state.doc.objects.length === 1);
  await page.keyboard.type('COMPU');
  // Mayús + flechas seleccionan; Inicio/Fin; borrar hacia adelante
  await page.keyboard.press('Shift+ArrowLeft'); await page.keyboard.press('Shift+ArrowLeft');
  const sel = await page.evaluate(() => { const c = document.getElementById('escritura'); return [c.selectionStart, c.selectionEnd, document.querySelectorAll('#capaUI .seleccion').length]; });
  assert.ok(sel[0] === 3 && sel[1] === 5 && sel[2] === 1, 'Mayús + flechas seleccionan y se ve: ' + sel);
  await page.keyboard.press('Home'); await page.keyboard.press('Delete');
  await until(page, () => state.doc.objects[0].texto === 'OMPU');
  await page.keyboard.press('End'); await page.keyboard.type('S');
  await until(page, () => state.doc.objects[0].texto === 'OMPUS');
  await captura(page, 'compu-02-escribiendo');
  await page.keyboard.press('Escape');
  await until(page, () => !writing);
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => document.querySelectorAll('#capaUI .asa').length), 5, 'con ratón, la elegida trae cuatro asas de escala y una de giro');
  await captura(page, 'compu-03-capa-elegida');
  let b = await caja(page);
  const e0 = await page.evaluate(() => object().escala);
  const esquina = { x: b.x + b.w / 2 + 4, y: b.y + b.h / 2 + 4 };
  await arrastra(esquina, { x: b.x + (esquina.x - b.x) * 1.5, y: b.y + (esquina.y - b.y) * 1.5 });
  const e1 = await page.evaluate(() => object().escala);
  assert.ok(Math.abs(e1 / e0 - 1.5) < .08, 'la asa de la esquina escala: ' + e0 + ' → ' + e1);
  b = await caja(page);
  await arrastra({ x: b.x, y: b.y - b.h / 2 - 4 - 26 }, { x: b.x + 120, y: b.y }, 10, () => captura(page, 'compu-04-girando'));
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
  await page.keyboard.press(cmd + '+d');
  await until(page, () => state.doc.objects.length === 2);
  b = await caja(page);
  await arrastra({ x: b.x, y: b.y }, { x: r0.x + r0.w / 2 + 3, y: b.y + 60 }, 10, () => captura(page, 'compu-05-arrastrando-guias'));
  await page.keyboard.press('Delete');
  await until(page, () => state.doc.objects.length === 1);
  await page.keyboard.press(cmd + '+z');
  await until(page, () => state.doc.objects.length === 2);
  step('con ratón: escribir con Mayús+flechas, Inicio, Supr y Fin; asas de escala y de giro, rueda, flechas, ⌘D, Supr y ⌘Z', { sel, escala: [+e0.toFixed(2), +e1.toFixed(2), +e2.toFixed(2)], giro: +(giro * 180 / Math.PI).toFixed(1) });
  if (await page.evaluate(() => !!selected)) await page.click('#soltarCapa');
  await page.click('#rail [data-k=pegatina]');
  await until(page, () => !!document.querySelector('#deskPanel .bj-hoja'));
  await page.locator('#deskPanel .bj-hoja button[aria-label="RECTÁNGULO"]').first().click();
  await until(page, () => object()?.tipo === 'figura');
  await page.click('#deskPanel [data-k=tab-mandos]');
  await page.click('#deskPanel [data-k=mando-grosor]');
  await page.waitForTimeout(200);
  await captura(page, 'compu-06-tira-forma');
  await until(page, () => document.querySelectorAll('#mesaCapas .pila .capa-fila').length >= 4);
  await page.waitForTimeout(300);
  await captura(page, 'compu-07-pila');
  if (await page.evaluate(() => !!selected)) await page.click('#soltarCapa');   // (SACAR y ‹ van en la cabecera sin capa elegida)
  await page.click('#out');
  await until(page, () => /EN EL CARRETE/.test(document.getElementById('aviso').textContent), null, 60000);
  await captura(page, 'compu-09-sacar');
  await page.click('#back');
  await until(page, () => state.view === 'home' && document.querySelectorAll('#gallery .card').length === 8);
  await page.locator('#gallery .card').nth(2).click();
  await until(page, () => state.view === 'editor' && state.doc.objects.some(o => o.role === 'title') && art.width > 100);
  await page.waitForTimeout(300);
  b = await caja(page, await page.evaluate(() => state.doc.objects.find(o => o.role === 'title').id));
  await arrastra({ x: b.x, y: b.y }, { x: b.x + 40, y: b.y - 140 });
  await page.waitForTimeout(250);
  await captura(page, 'compu-08-plantilla-capa-movida');
  // PINCEL y BANDEJA con ratón, en una pieza EN BLANCO
  if (await page.evaluate(() => !!selected)) await page.click('#soltarCapa');
  await page.click('#back');
  await until(page, () => state.view === 'home');
  await page.click('#enBlanco');
  await until(page, () => state.view === 'editor' && state.doc.objects.length === 0 && art.width > 100);
  const r1 = await page.evaluate(() => { const r = art.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.click('#rail [data-k=pincel]');
  await page.click('#deskPanel [data-k=op-neon]');   // (en la compu, las puntas van en la rejilla de la columna)
  await arrastra({ x: r1.x + r1.w * .2, y: r1.y + r1.h * .3 }, { x: r1.x + r1.w * .8, y: r1.y + r1.h * .45 }, 12, () => captura(page, 'compu-10-pincel'));
  await page.click(':is(#mesaFila,#deskPanel) [data-k=listo]');
  await page.click('#rail [data-k=pegatina]');
  await until(page, () => !!document.querySelector('#deskPanel .bj-hoja'));
  await page.waitForTimeout(400);
  await captura(page, 'compu-11-bandeja-forma');
  await page.click('#deskPanel .bj-cat[data-cat=vinil]');
  await page.locator('#deskPanel .bj-hoja .bj-fila:not(.recientes) button[aria-label="FLOR"]').first().click();
  await until(page, () => object()?.tipo === 'pegatina');
  await page.evaluate(() => { selected = null; drawRail(); });
  await page.click('#rail [data-k=foto]');
  await until(page, () => !!document.querySelector('#deskPanel .bj-hoja'));
  await page.waitForTimeout(300);
  await captura(page, 'compu-12-bandeja-imagen');
  await page.click('#rail [data-k=foto]');
  await until(page, () => !document.querySelector('.bj-hoja'));
  await page.waitForTimeout(500);
  await captura(page, 'compu-13-pieza-libre-pila');
  assert.ok(await page.evaluate(() => state.doc.objects.map(o => o.tipo).join() === 'trazo,pegatina'), 'con ratón: un trazo y una pegatina');
  step('con ratón: mandos de la figura, CAPAS, SACAR, una plantilla con una capa movida, PINCEL, PEGATINA y FOTO');
  await context.close();
}

// 10 · El texto en el teléfono: FORMATO, MOVIMIENTO, CURVA, VHS y PÍXEL, GRANO.
async function texto(browser, origin, errors) {
  const context = await browser.newContext({ ...PIXEL });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push('texto: ' + String(e)));
  const toca = async (x, y, espera = 250) => { await page.touchscreen.tap(x, y); await page.waitForTimeout(espera); };
  const tecla = async sel => { const l = page.locator(sel).first(); await l.scrollIntoViewIfNeeded(); const b = await l.boundingBox(); assert.ok(b, 'a la vista: ' + sel); await toca(b.x + b.width / 2, b.y + b.height / 2); };
  const MANDOS = () => page.evaluate(() => [...document.querySelectorAll('#editor button, #editor input[type=range]')].filter(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && b.offsetParent && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight; }).map(b => { const r = b.getBoundingClientRect(); return { k: b.dataset.k || b.id || b.textContent, w: Math.round(r.width), h: Math.round(r.height) }; }).filter(x => x.w < 44 || x.h < 44));
  // (lo que dibuja una capa sola a 540 × 675, en un instante del bucle: su firma)
  const FIRMA = `(o, t) => { const d = { ...state.doc, objects: [o], fondo: { tipo: 'liso' } }, c = document.createElement('canvas'); c.width = 540; c.height = 675; c.__capa = 'firma'; Dibujo.draw(c, d, null, t); const px = c.getContext('2d').getImageData(0, 0, 540, 675).data; let h = 2166136261 >>> 0; for (let i = 0; i < px.length; i++) h = Math.imul(h ^ px[i], 16777619) >>> 0; return h; }`;
  await page.goto(origin + '/estudio2/');
  await until(page, () => !document.body.dataset.cargando && !document.getElementById('home').hidden);
  // (ninguna letra nueva se pide al abrir la página)
  const diferidas = await page.evaluate(() => flipTipos.familias().filter(f => f.lista === false).map(f => f.id)), alCargar = diferidas.length;
  await tecla('#enBlanco');
  await until(page, () => state.view === 'editor' && art.width > 100);
  const r0 = await page.evaluate(() => { const r = art.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  // GRANO al nacer sobre liso: nada
  await toca(r0.x + r0.w * .5, r0.y + r0.h * .25, 0);
  await page.keyboard.type('LISO');
  await tecla('#rail [data-k=listo]');
  const liso = await page.evaluate(() => state.doc.objects[0]);
  assert.ok(liso.texto === 'LISO' && liso.grano == null, 'sobre un fondo liso el texto nace sin grano: ' + JSON.stringify(liso));
  // FORMATO a un toque: la tecla de la barra abre los formatos dibujados; cambiar conserva el lugar relativo y es un paso
  await tecla('#soltarCapa');
  await tecla('#formato');
  const fila = await page.evaluate(() => [...document.querySelectorAll('#mobileTools .rejilla.formatos button')].map(b => b.textContent));
  assert.deepEqual(fila, ['CARTEL 4:5', 'HISTORIA 9:16', 'CUADRADO 1:1', 'PORTADA 16:9'], 'la tecla de formato abre directo los formatos: ' + fila);
  assert.deepEqual(await MANDOS(), [], 'la fila de formatos: teclas de 44 px o más');
  const pasos = await page.evaluate(() => previous.length), lugar = await page.evaluate(() => [state.doc.objects[0].x, state.doc.objects[0].y]);
  await tecla('#mobileTools [data-k=formato-1]');
  const nueve = await page.evaluate(() => ({ f: state.doc.format, tecla: document.getElementById('formato').textContent, pasos: previous.length, lugar: [state.doc.objects[0].x, state.doc.objects[0].y] }));
  assert.ok(nueve.f === 1 && nueve.tecla === '9:16' && nueve.pasos === pasos + 1 && JSON.stringify(nueve.lugar) === JSON.stringify(lugar), 'HISTORIA 9:16 a un toque, un paso de deshacer, la capa en su lugar relativo: ' + JSON.stringify(nueve));
  await tecla('#undo');
  assert.equal(await page.evaluate(() => state.doc.format), 0, 'DESHACER regresa el formato');
  await page.evaluate(() => { panel = ''; drawRail(); });
  // una foto con grano de fondo (hecha aquí: degradado con ruido)
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1125; const k = c.getContext('2d'), g = k.createLinearGradient(0, 0, 0, 1125); g.addColorStop(0, '#3f7fb8'); g.addColorStop(1, '#c0784a'); k.fillStyle = g; k.fillRect(0, 0, 900, 1125);
    const im = k.getImageData(0, 0, 900, 1125), d = im.data; let s = 7; const r = () => { s = (s * 1103515245 + 12345) >>> 0; return s / 4294967296; };
    for (let i = 0; i < d.length; i += 4) { const n = (r() + r() + r() - 1.5) * 34; d[i] += n; d[i + 1] += n; d[i + 2] += n; } k.putImageData(im, 0, 0);
    const b = await new Promise(ok => c.toBlob(ok, 'image/png')), id = await flipProyectos.guardaFoto(b); await flipProyectos.imagen(id);
    checkpoint(); state.doc.fondo = { tipo: 'imagen', fotoId: id, x: .5, y: .5, escala: 1 }; selected = null; editorDirty = true; saved(); drawRail();
  });
  await page.waitForTimeout(300);
  await toca(r0.x + r0.w * .5, r0.y + r0.h * .6, 0);
  await page.keyboard.type('FOTO');
  await tecla('#rail [data-k=listo]');
  const foto = await page.evaluate(() => { const o = object(); return { texto: o.texto, grano: o.grano, tam: o.granoTam }; });
  assert.ok(foto.texto === 'FOTO' && foto.grano > 0 && foto.tam >= 0, 'sobre una foto el texto nace con su grano: ' + JSON.stringify(foto));
  const tira = await teclasRail(page);
  await tecla('#rail [data-k=tab-forma]'); tira.push(...await teclasRail(page));
  await tecla('#rail [data-k=tab-mas]'); tira.push(...await teclasRail(page));
  assert.ok(['tab-efecto', 'tab-mover', 'curva', 'grano'].every(k => tira.includes(k)), 'el texto trae EFECTO, MOVIMIENTO, CURVA (en FORMA) y GRANO (en MÁS): ' + tira);
  // el grano se come la orilla: el alfa del borde cambia (y la luz de dentro)
  const orilla = await page.evaluate(() => {
    const o = object(), pinta = g => { const x = { ...structuredClone(o) }; if (g) x.grano = g; else delete x.grano; const d = { ...state.doc, objects: [x], fondo: { tipo: 'liso' } }, c = document.createElement('canvas'); c.width = 540; c.height = 675; c.__capa = 'orilla'; Dibujo.draw(c, d, null, 0, null, null, { sinFondo: true }); return c.getContext('2d').getImageData(0, 0, 540, 675).data; };
    const a = pinta(0), b = pinta(.6); let borde = 0, luz = 0; for (let i = 3; i < a.length; i += 4) { if (a[i] > 0 && a[i] < 255 && Math.abs(a[i] - b[i]) > 30) borde++; if (a[i] === 255 && b[i] === 255 && Math.abs(a[i - 3] - b[i - 3]) > 6) luz++; } return { borde, luz };
  });
  assert.ok(orilla.borde > 20 && orilla.luz > 200, 'el grano se come la orilla y mueve la luz de la letra: ' + JSON.stringify(orilla));
  // LETRA diferida: se pide cuando su ficha llega a la vista (la ficha se pinta con su familia) o al elegirla, llega sola
  // y el dibujo cambia (aun con grano, que va por la gráfica); CURSIVA lo cambia otra vez
  await tecla('#rail [data-k=tab-letra]');
  const conGorda = await page.evaluate(F => (0, eval)(F)(object(), .1), FIRMA);
  // (las diferidas cuyas fichas se han visto: solo esas pueden haberse pedido)
  const vistas = new Set();
  const mira = () => page.evaluate(d => [...document.querySelectorAll('.ficha[data-k^="op-"]')].filter(b => { const r = b.getBoundingClientRect(); return b.getClientRects().length && r.bottom > 0 && r.top < innerHeight; }).map(b => b.dataset.k.slice(3)).filter(id => d.includes(id)), diferidas);
  for (const id of await mira()) vistas.add(id);
  await tecla('#rail [data-k=todas]');
  await page.waitForTimeout(300);
  for (const id of await mira()) vistas.add(id);
  const moda = await page.evaluate(() => flipTipos.familias().find(f => f.nombre === 'MODA').id);
  await page.locator('#mobileTools .rejilla:not(.recientes) [data-k="op-' + moda + '"]').scrollIntoViewIfNeeded();
  for (const id of await mira()) vistas.add(id);
  await page.locator('#mobileTools .rejilla:not(.recientes) [data-k="op-' + moda + '"]').tap();
  await page.waitForFunction(() => flipTipos.familias().find(f => f.nombre === 'MODA').lista === true, null, { timeout: 10000 });
  await page.waitForTimeout(250);
  for (const id of await mira()) vistas.add(id);
  const letraNueva = await page.evaluate(([F, d]) => { const o = object(), f = (0, eval)(F), redonda = f(o, .1); o.cursiva = true; const cursiva = f(o, .1); delete o.cursiva; return { letra: o.letra, redonda, cursiva, tecla: !!document.querySelector('#mobileTools [data-k=cursiva]'), pedidas: flipTipos.familias().filter(f => d.includes(f.id) && f.lista !== false).map(f => f.id) }; }, [FIRMA, diferidas]);
  const deMas = letraNueva.pedidas.filter(id => !vistas.has(id));
  // (diferidas al cargar: las 14 externas de flipTipos y las 5 letras de CAPAS —PIXEL, VIDEO, SERIF, LECTURA, BOOM— de letras-capas.js)
  assert.ok(alCargar === 19 && deMas.length === 0 && letraNueva.pedidas.length >= 1, 'ninguna letra nueva se pide al cargar, y luego solo las que se ven o se eligen: ' + JSON.stringify({ alCargar, pedidas: letraNueva.pedidas, vistas: [...vistas], deMas }));
  assert.ok(typeof letraNueva.letra === 'string' && letraNueva.redonda !== conGorda && letraNueva.cursiva !== letraNueva.redonda && letraNueva.tecla, 'la letra nueva llega, se dibuja y tiene CURSIVA: ' + JSON.stringify({ ...letraNueva, conGorda }));
  const alAbrir = await page.evaluate(async () => { const antes = flipTipos.familias().filter(v => v.lista === false).map(v => v.id); await flipProyectos.prepara({ doc: { objects: [{ tipo: 'texto', letra: 'LAVA' }, { tipo: 'pegatina', figura: 'gafete' }] } }); const f = flipTipos.familias(); return { lava: f.find(v => v.id === 'LAVA').lista, rotulo: f.find(v => v.id === 'CLARA').lista, faltan: f.filter(v => v.lista === false).length, esperadas: antes.filter(id => id !== 'LAVA' && id !== 'CLARA').length }; });
  assert.ok(alAbrir.lava === true && alAbrir.rotulo === true && alAbrir.faltan === alAbrir.esperadas, 'al preparar un proyecto llegan las letras que usa (y solo esas): ' + JSON.stringify(alAbrir));
  await tecla('#mobileTools [data-k=cerrar]');
  await page.evaluate(() => { checkpoint(); object().letra = 0; delete object().cursiva; editorDirty = true; saved(); panel = ''; drawRail(); });
  // MOVIMIENTO por capa: FLOTAR (por id); la pieza se mueve
  await tecla('#rail [data-k=tab-mover]');
  assert.deepEqual(await MANDOS(), [], 'la fila de MOVIMIENTO: teclas de 44 px o más');
  await tecla('#rail [data-k=op-flotar]');
  const mov = await page.evaluate(F => { const o = object(), f = (0, eval)(F); return { mov: o.mov, mueve: Dibujo.seMueve(state.doc), cambia: f(o, .1) !== f(o, .35) }; }, FIRMA);
  assert.ok(mov.mov === 'flotar' && mov.mueve && mov.cambia, 'MOVIMIENTO por capa: FLOTAR (por id), la pieza se mueve y cambia con el bucle: ' + JSON.stringify(mov));
  // CURVA: la caja cambia en vivo; deshacer la regresa
  await tecla('#rail [data-k=tab-forma]');
  await tecla('#rail [data-k=curva]');
  const caja0 = await page.evaluate(() => { const b = Lienzo.caja(object(), state.doc, 1000, 1250); return [Math.round(b.width), Math.round(b.height)]; });
  const p60 = await page.evaluate(([F, a]) => (0, eval)(F)(a), [PUNTO_DESL, ['#rail .deslizador2', -100, 100, 60]]);
  await toca(p60.x, p60.y);
  const caja1 = await page.evaluate(() => { const b = Lienzo.caja(object(), state.doc, 1000, 1250); return { curva: object().curva, caja: [Math.round(b.width), Math.round(b.height)] }; });
  assert.ok(caja1.curva === 60 && caja1.caja[1] > caja0[1] * 1.2, 'CURVA +60: la caja se vuelve la del arco: ' + JSON.stringify({ caja0, caja1 }));
  await page.waitForTimeout(150);
  await captura(page, 'tel-20-curva');
  await tecla('#undo');
  const caja2 = await page.evaluate(() => { const o = state.doc.objects.find(x => x.texto === 'FOTO'), b = Lienzo.caja(o, state.doc, 1000, 1250); return { curva: o.curva, caja: [Math.round(b.width), Math.round(b.height)] }; });
  assert.ok(caja2.curva == null && JSON.stringify(caja2.caja) === JSON.stringify(caja0), 'DESHACER regresa la curva y su caja: ' + JSON.stringify(caja2));
  // VHS y PÍXEL pintan distinto de LISO
  await page.evaluate(() => { selected = state.doc.objects.find(x => x.texto === 'FOTO').id; info(); drawRail(); });
  await tecla('#rail [data-k=tab-efecto]');
  await tecla('#rail [data-k=todas]');
  const efectos = await page.evaluate(() => [...document.querySelectorAll('#mobileTools .rejilla:not(.recientes) .ficha span')].map(b => b.textContent));
  assert.ok(efectos.includes('VHS') && efectos.includes('PÍXEL'), 'EFECTO ofrece VHS y PÍXEL, dibujados: ' + efectos);
  const firmas = await page.evaluate(F => { const f = (0, eval)(F), o = structuredClone(object()); delete o.mov; delete o.grano; const r = {}; for (const [n, e] of [['liso', 0], ['vhs', 8], ['pixel', 9]]) { o.efecto = e; r[n] = [f(o, .16), f(o, .5)]; } return r; }, FIRMA);
  assert.ok(firmas.vhs[0] !== firmas.liso[0] && firmas.pixel[0] !== firmas.liso[0] && firmas.vhs[0] !== firmas.vhs[1], 'VHS y PÍXEL pintan distinto de LISO, y el VHS cambia con sus ráfagas: ' + JSON.stringify(firmas));
  await tecla('#mobileTools .rejilla:not(.recientes) [data-k=op-8]');
  assert.ok(await page.evaluate(() => object().efecto === 8 && Dibujo.seMueve(state.doc)), 'VHS elegido: la pieza se mueve (sus ráfagas)');
  await tecla('#mobileTools [data-k=cerrar]');
  await tecla('#rail [data-k=tab-color-color]'); await tecla('#rail [data-k=tab-efecto]');
  const activa = await page.evaluate(() => { const b = document.querySelector('#rail .viva [aria-pressed=true]'), m = b.parentElement.getBoundingClientRect(), r = b.getBoundingClientRect(); return b.dataset.k === 'op-8' && r.left >= m.left - 1 && r.right <= m.right + 1; });
  assert.ok(activa, 'al abrir EFECTO, la tecla activa (VHS) queda a la vista');
  // GRANO: su deslizador; en 0 la capa se queda sin el campo
  await tecla('#rail [data-k=tab-mas]');
  await tecla('#rail [data-k=grano]');
  const p0 = await page.evaluate(([F, a]) => (0, eval)(F)(a), [PUNTO_DESL, ['#rail .deslizador2', 0, 100, 0]]);
  await toca(p0.x, p0.y);
  assert.ok(await page.evaluate(() => object().grano == null), 'GRANO en 0: sin campo (como una capa de antes)');
  assert.deepEqual(await MANDOS(), [], 'la tira y el deslizador de GRANO: 44 px o más');
  await captura(page, 'tel-21-grano');
  step('el texto: FORMATO a un toque, MOVIMIENTO, CURVA con deshacer, VHS y PÍXEL, GRANO al nacer que se come la orilla', { foto, orilla, caja0, caja1: caja1.caja });
  await context.close();
}

async function revelarDetras(browser, origin, errors) {
  const context = await browser.newContext({ ...PIXEL });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push('revelar: ' + String(e)));
  const cdp = await context.newCDPSession(page);
  const toca = async (x, y, espera = 250) => { await page.touchscreen.tap(x, y); await page.waitForTimeout(espera); };
  const tecla = async sel => { const l = page.locator(sel).first(); await l.scrollIntoViewIfNeeded(); const b = await l.boundingBox(); assert.ok(b, 'a la vista: ' + sel); await toca(b.x + b.width / 2, b.y + b.height / 2); };
  const MANDOS = () => page.evaluate(() => [...document.querySelectorAll('#editor button, #editor input[type=range]')].filter(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && b.offsetParent && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight; }).map(b => { const r = b.getBoundingClientRect(); return { k: b.dataset.k || b.id || b.textContent, w: Math.round(r.width), h: Math.round(r.height) }; }).filter(x => x.w < 44 || x.h < 44));
  const trazo = async pts => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1], id: 1 }] });
    for (const p of pts.slice(1)) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1], id: 1 }] }); await page.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(350);
  };
  // (la pieza a 540 × 675 por el camino de la salida: sus bytes, la esquina de abajo a la izquierda —lejos del título— y la media)
  const PIEZA = `(cambia) => { const d = structuredClone(state.doc); if (cambia) cambia(d); const c = document.createElement('canvas'); c.width = 540; c.height = 675; c.__capa = 'prueba:revelar'; Dibujo.draw(c, d, null, 0);
    const px = c.getContext('2d').getImageData(0, 0, 540, 675).data; let h = 2166136261 >>> 0; for (let i = 0; i < px.length; i++) h = Math.imul(h ^ px[i], 16777619) >>> 0;
    let e = 0, n = 0; for (let y = 600; y < 670; y++) for (let x = 5; x < 120; x++) { const i = (y * 540 + x) * 4; e += px[i] + px[i + 1] + px[i + 2]; n += 3; } return { h, esquina: +(e / n).toFixed(2), px: Array.from(px.subarray(((640 * 540) + 60) * 4, ((640 * 540) + 60) * 4 + 3)) }; }`;
  const pieza = (cambia = null) => page.evaluate(([F, c]) => (0, eval)(F)(c ? (0, eval)(c) : null), [PIEZA, cambia]);
  await page.goto(origin + '/estudio2/');
  await until(page, () => !document.body.dataset.cargando && !document.getElementById('home').hidden);
  await tecla('#enBlanco');
  await until(page, () => state.view === 'editor' && art.width > 100);
  // una foto con grano de fondo y un título blanco encima
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1125; const k = c.getContext('2d'), g = k.createLinearGradient(0, 0, 0, 1125); g.addColorStop(0, '#2d5f93'); g.addColorStop(1, '#8a5a3a'); k.fillStyle = g; k.fillRect(0, 0, 900, 1125);
    const im = k.getImageData(0, 0, 900, 1125), d = im.data; let s = 11; const r = () => { s = (s * 1103515245 + 12345) >>> 0; return s / 4294967296; };
    for (let i = 0; i < d.length; i += 4) { const n = (r() + r() + r() - 1.5) * 30; d[i] += n; d[i + 1] += n; d[i + 2] += n; } k.putImageData(im, 0, 0);
    const b = await new Promise(ok => c.toBlob(ok, 'image/png')), id = await flipProyectos.guardaFoto(b); await flipProyectos.imagen(id);
    checkpoint(); state.doc.fondo = { tipo: 'imagen', fotoId: id, x: .5, y: .5, escala: 1 };
    const t = Lienzo.normaliza(Lienzo.crea('texto', { texto: 'UN MARTES', color: '#ffffff' }, state.doc)); t.y = .3; t.escala = 1.3; state.doc.objects.push(t);
    selected = null; editorDirty = true; saved(); drawRail();
  });
  await page.waitForTimeout(300);
  const sin = await pieza();
  // REVELAR: la fila
  await tecla('#rail [data-k=pieza]');
  await tecla('#rail [data-k=tab-revelar]');
  assert.deepEqual(await MANDOS(), [], 'la fila de REVELAR: teclas de 44 px o más');
  await tecla('#rail [data-k=todas]');
  const FICHAS = () => page.evaluate(() => [...document.querySelectorAll('#mobileTools .rejilla.filtros > .ficha span')].map(b => b.textContent));
  const digital = await FICHAS();
  assert.ok(digital.length === 15 && digital[0] === 'DSi' && digital.includes('VFD') && digital.includes('COMIC'), 'FILTROS abre con las quince cámaras digitales, dibujadas: ' + digital);
  await tecla('#mobileTools [data-k=cajon-film]');
  const fila = await FICHAS();
  assert.ok(fila.length === 17 && fila.includes('RETRATO 400') && fila.includes('B/N CLÁSICO 400') && fila.includes('CINE 500T'), 'FILM: las 17 películas, con los nombres de la cámara: ' + fila);
  assert.deepEqual(await MANDOS(), [], 'la hoja de REVELAR: teclas de 44 px o más');
  const pasos = await page.evaluate(() => previous.length);
  await tecla('#mobileTools .rejilla.filtros [data-k=op-RETRATO400]');
  await until(page, () => state.doc.style.revelado?.id === 'RETRATO400' && Revelado.listas.has('RETRATO400'), null, 20000);
  const uno = await page.evaluate(() => ({ rev: state.doc.style.revelado, pasos: previous.length, reparto: Revelado.reparto(state.doc, photo) }));
  assert.ok(uno.pasos === pasos + 1 && uno.reparto === 'puesto' && JSON.stringify(uno.rev) === '{"id":"RETRATO400"}', 'un toque revela, por id y con un paso de deshacer; con foto debajo, LO PUESTO: ' + JSON.stringify(uno));
  const puesto = await pieza();
  assert.ok(puesto.h !== sin.h && Math.abs(puesto.esquina - sin.esquina) < .2, 'LO PUESTO cambia la pieza y deja la foto como está lejos del título: ' + JSON.stringify({ sin: sin.esquina, puesto: puesto.esquina }));
  // FOTO TAMBIÉN: también la foto pasa por la película
  await until(page, () => document.querySelector('#mobileTools [data-k=sobre-todo]'), null, 20000);
  await tecla('#mobileTools [data-k=sobre-todo]');
  await tecla('#mobileTools [data-k=cerrar]');
  const todo = await pieza();
  assert.ok(await page.evaluate(() => state.doc.style.revelado.foto === true && Revelado.reparto(state.doc, photo) === 'todo'), 'FOTO TAMBIÉN: se revela todo');
  assert.ok(todo.h !== puesto.h && Math.abs(todo.esquina - sin.esquina) > 1, 'con FOTO TAMBIÉN la foto también cambia: ' + JSON.stringify({ sin: sin.esquina, todo: todo.esquina }));
  // DSI también revela; B/N deja la letra blanca sin color
  const dsi = await pieza('d => { d.style.revelado = { id: "DSI" }; }');
  assert.ok(dsi.h !== sin.h && Math.abs(dsi.esquina - sin.esquina) < .2, 'DSI revela lo puesto y deja la foto: ' + JSON.stringify(dsi.esquina));
  // DESHACER regresa a la pieza de antes, punto por punto
  await tecla('#undo'); await tecla('#undo');
  assert.ok(await page.evaluate(() => state.doc.style.revelado == null), 'DESHACER quita el revelado');
  assert.equal((await pieza()).h, sin.h, 'sin revelado la pieza es la de antes, punto por punto');
  // se guarda en el proyecto
  await tecla('#rail [data-k=todas]');
  await tecla('#mobileTools .rejilla:not(.recientes) [data-k=op-BNCLASICO400]');
  const guardado = await page.evaluate(async () => { sucio = true; await persiste(); const r = await flipProyectos.lee(state.id); return r.doc.style.revelado; });
  assert.deepEqual(guardado, { id: 'BNCLASICO400' }, 'el revelado se guarda en el proyecto por id');
  await captura(page, 'tel-30-revelar');
  await page.evaluate(() => { delete state.doc.style.revelado; panel = ''; Banda.sueltaModo(); editorDirty = true; drawRail(); });
  // DETRÁS: en la tira del texto; su fila es la de abajo
  let r0 = await page.evaluate(() => { const r = art.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  let t0 = await caja(page, await page.evaluate(() => state.doc.objects[0].id));
  await toca(t0.x, t0.y);
  await until(page, () => selected === state.doc.objects[0].id);
  await tecla('#rail [data-k=tab-mas]');
  await tecla('#rail [data-k=detras]');
  await until(page, () => Detras.activa() && document.querySelector('#rail .detras-fila'));
  // (al abrirse la fila la pieza cambia de tamaño: se mide otra vez ya quieta, o el trazo cae corrido de donde se mira)
  await page.waitForTimeout(400);
  r0 = await page.evaluate(() => { const r = art.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  t0 = await caja(page, await page.evaluate(() => state.doc.objects[0].id));
  const filaD = await page.evaluate(() => [...document.querySelectorAll('#rail .detras-fila button, #rail .detras-fila input')].map(b => b.dataset.k || b.type));
  assert.deepEqual(filaD, ['detras-listo', 'detras-modo', 'range', 'detras-deshacer', 'detras-iman', 'detras-ver', 'detras-punta'], 'DETRÁS: ✓ LISTO · BORRAR/DEVOLVER · TAMAÑO · ↶ · IMÁN · VER · PUNTA en la fila de abajo: ' + filaD);
  assert.deepEqual(await MANDOS(), [], 'la fila de DETRÁS: teclas de 44 px o más');
  const cabeD = await page.evaluate(() => { const f = document.querySelector('#rail .detras-fila'); return { ancho: f.clientWidth, largo: f.scrollWidth, listos: document.querySelectorAll('#rail [data-k$=listo], #rail [data-k=listo-modulo]').length, deslizador: Math.round(f.querySelector('.detras-tam').getBoundingClientRect().width) }; });
  assert.ok(cabeD.largo <= cabeD.ancho + 1 && cabeD.listos === 1 && cabeD.deslizador >= 60, 'la fila de DETRÁS cabe entera en el teléfono, sin deslizarla, con un solo ✓ y su deslizador: ' + JSON.stringify(cabeD));
  const filaMide = await page.evaluate(() => { const h = [...document.querySelectorAll('#rail .detras-fila > *')].map(e => e.getBoundingClientRect()); let encima = 0; for (let i = 1; i < h.length; i++) if (h[i].left < h[i - 1].right - .5) encima++; const f = document.querySelector('#rail .detras-fila'); return { encima, alto: Math.max(...h.map(r => r.height)), desliza: getComputedStyle(f).overflowX }; });
  assert.ok(filaMide.encima === 0 && filaMide.alto <= 52 && /auto|scroll/.test(filaMide.desliza), 'la fila de DETRÁS: una sola fila, sin encimados, y se desliza si no cabe: ' + JSON.stringify(filaMide));
  const pasosD = await page.evaluate(() => previous.length);
  const X = t0.x, pts = []; for (let i = 0; i <= 10; i++) pts.push([X + Math.sin(i) * 3, t0.y - t0.h * .45 + t0.h * .9 * i / 10]);
  await trazo(pts);
  // (la máscara en el centro del trazo y lo que queda de la capa junto a él, sola sobre transparente)
  const MIRA = `() => { const o = state.doc.objects[0], W = 540, H = 675, f = [${(X - r0.x) / r0.w}, ${(t0.y - r0.y) / r0.h}];
    const m = Lienzo.mascara(o, state.doc, W, H, null), a = m ? m.getContext('2d').getImageData(Math.round(f[0] * W), Math.round(f[1] * H), 1, 1).data[3] : 0;
    const alfa = det => { const x = structuredClone(o); if (det) x.detras = o.detras; else delete x.detras; const d = { ...structuredClone(state.doc), objects: [x], fondo: { tipo: 'liso' } }; delete d.style.revelado; const c = document.createElement('canvas'); c.width = W; c.height = H; c.__capa = 'prueba:alfa'; Dibujo.draw(c, d, null, 0, null, null, { sinFondo: true });
      const px = c.getContext('2d').getImageData(Math.round(f[0] * W) - 12, Math.round(f[1] * H) - 12, 24, 24).data; let s = 0; for (let i = 3; i < px.length; i += 4) s += px[i]; return s; };
    const con = alfa(true), sin = alfa(false); return { mascara: a, trazos: o.detras?.trazos?.length || 0, x: o.x, queda: sin ? +(con / sin).toFixed(3) : null }; }`;
  const mira = () => page.evaluate(F => (0, eval)(F)(), MIRA);
  const d1 = await mira();
  assert.ok(d1.trazos === 1 && d1.mascara > 200 && d1.queda < .2 && await page.evaluate(n => previous.length === n + 1, pasosD), 'el dedo borra la capa donde pinta (un paso de deshacer por trazo): ' + JSON.stringify(d1));
  // el núcleo del trazo, al 100 %: con IMÁN (de fábrica a vista completa) sobre una foto de grano sin orilla
  const nucleo = await page.evaluate(([pts, r0]) => { const o = state.doc.objects[0], t = o.detras.trazos[0], W = 540, H = 675, m = Lienzo.mascara(o, state.doc, W, H, photo).getContext('2d').getImageData(0, 0, W, H).data, v = [];
    for (const [x, y] of pts) { const X = Math.round((x - r0.x) / r0.w * W), Y = Math.round((y - r0.y) / r0.h * H); for (const dx of [-2, 0, 2]) v.push(m[4 * (Y * W + X + dx) + 3]); }
    return { i: t.i, min: Math.min(...v), n: v.length }; }, [pts.slice(1, -1), r0]);
  assert.ok(nucleo.i === 1 && nucleo.min === 255, 'con IMÁN sobre un fondo sin orilla, donde pasó el dedo la capa se va al 100 % (alfa 255 en el núcleo): ' + JSON.stringify(nucleo));
  // en el editor se ve el resultado (sin fantasma): donde se borró, la vista es la foto como sin el título
  const vista = await page.evaluate(([f]) => { const x = art.getContext('2d').getImageData(Math.round(f[0] * art.width) - 3, Math.round(f[1] * art.height) - 3, 6, 6).data, c = document.createElement('canvas'); c.width = art.width; c.height = art.height; c.__capa = 'prueba:vista';
    Dibujo.draw(c, { ...state.doc, objects: [] }, photo, 0); const y = c.getContext('2d').getImageData(Math.round(f[0] * art.width) - 3, Math.round(f[1] * art.height) - 3, 6, 6).data; let s = 0; for (let i = 0; i < x.length; i += 4) s += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]); return +(s / (x.length * .75)).toFixed(2); }, [[(X - r0.x) / r0.w, (t0.y - r0.y) / r0.h]]);
  assert.ok(vista < 6, 'el editor muestra la pieza como va a salir (lo borrado no se asoma): ' + vista);
  await captura(page, 'tel-31-detras');
  // ✓ LISTO y se arrastra la capa: la máscara se queda en la pieza
  await tecla('#rail [data-k=detras-listo]');
  assert.ok(await page.evaluate(() => !Detras.activa() && selected === state.doc.objects[0].id && !art.style.transform), '✓ LISTO: de vuelta a la tira de la capa');
  const de = await caja(page, await page.evaluate(() => state.doc.objects[0].id));
  const cuadros = [[[de.x + de.w * .3, de.y]]]; for (let s2 = 1; s2 <= 8; s2++) cuadros.push([[de.x + de.w * .3 + 3 * s2, de.y + 2 * s2]]);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cuadros[0][0][0], y: cuadros[0][0][1], id: 1 }] });
  for (const p of cuadros.slice(1)) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0][0], y: p[0][1], id: 1 }] }); await page.waitForTimeout(20); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(300);
  const d2 = await mira();
  assert.ok(Math.abs(d2.x - d1.x) > .02 && d2.mascara > 200 && d2.queda < .25, 'la capa se mueve y lo tapado se queda en su lugar de la pieza: ' + JSON.stringify({ d1, d2 }));
  // lo que se saca: a 1080 el sitio tapado es la foto (como sin el título)
  const salida = await page.evaluate(f => { const W = 1080, H = 1350, pinta = d => { const c = document.createElement('canvas'); c.width = W; c.height = H; c.__capa = 'prueba:salida'; Dibujo.draw(c, d, null, 0); return c.getContext('2d').getImageData(Math.round(f[0] * W) - 6, Math.round(f[1] * H) - 6, 12, 12).data; };
    const a = pinta(state.doc), b = pinta({ ...state.doc, objects: [] }); let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return +(s / (a.length * .75)).toFixed(2); }, [(X - r0.x) / r0.w, (t0.y - r0.y) / r0.h]);
  assert.ok(salida < 6, 'en lo que se saca, lo tapado deja ver la foto: ' + salida);
  // DEVOLVER: el mismo trazo despintando restaura la capa; ↶ de la fila quita el último trazo
  await page.evaluate(() => { state.doc.objects[0].x = state.doc.objects[0].x; });
  await tecla('#rail [data-k=detras]');
  await until(page, () => Detras.activa());
  await tecla('#rail [data-k=detras-modo]');
  assert.equal(await page.evaluate(() => document.querySelector('#rail [data-k=detras-modo]').textContent), 'DEVOLVER', 'un toque cambia BORRAR por DEVOLVER');
  await trazo(pts);
  const d3 = await mira();
  assert.ok(d3.trazos === 2 && d3.mascara < 40, 'DEVOLVER despinta: la máscara se va de ese sitio: ' + JSON.stringify(d3));
  await tecla('#rail [data-k=detras-deshacer]');
  const d4 = await mira();
  assert.ok(d4.trazos === 1 && d4.mascara > 200, '↶ quita el último trazo (y lo tapado vuelve): ' + JSON.stringify(d4));
  // VER: en el editor, la capa entera con lo tapado teñido; la salida no cambia
  const F0 = [(X - r0.x) / r0.w, (t0.y - r0.y) / r0.h];
  const firmaSalida = () => page.evaluate(() => { const c = document.createElement('canvas'); c.width = 540; c.height = 675; c.__capa = 'prueba:ver'; Dibujo.draw(c, state.doc, photo, 0); const px = c.getContext('2d').getImageData(0, 0, 540, 675).data; let h = 2166136261 >>> 0; for (let i = 0; i < px.length; i++) h = Math.imul(h ^ px[i], 16777619) >>> 0; return h; });
  const artEn = () => page.evaluate(f => Array.from(art.getContext('2d').getImageData(Math.round(f[0] * art.width), Math.round(f[1] * art.height), 1, 1).data), F0);
  const sinVer = { h: await firmaSalida(), px: await artEn() };
  await tecla('#rail [data-k=detras-ver]'); await page.waitForTimeout(300);
  const conVer = { h: await firmaSalida(), px: await artEn(), ver: await page.evaluate(() => Lienzo.ver === state.doc.objects[0].id) };
  await tecla('#rail [data-k=detras-ver]'); await page.waitForTimeout(300);
  assert.ok(conVer.ver && conVer.h === sinVer.h && conVer.px[0] - conVer.px[1] > 25 && sinVer.px[0] - sinVer.px[1] < 25 && (await artEn()).reduce((s, v, i) => s + Math.abs(v - sinVer.px[i]), 0) < 12, 'VER tiñe lo tapado en el editor y no cambia la salida: ' + JSON.stringify({ sinVer, conVer }));
  // ACERCAR: dos dedos a 8× sobre un palo de una letra (la vista se queda al soltar y se dibuja más fina); TAMAÑO chico;
  // un dedo pinta un tajo fino (literal: acercado de más, aunque IMÁN siga prendida) que sale en la exportación
  await tecla('#rail [data-k=detras-modo]');
  assert.equal(await page.evaluate(() => document.querySelector('#rail [data-k=detras-modo]').textContent), 'BORRAR', 'de vuelta a BORRAR');
  const palo = await page.evaluate(() => {
    // (el palo más lleno de la parte izquierda del texto, como se ve ahora: con lo ya tapado)
    const o = state.doc.objects[0], W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; c.__capa = 'prueba:palo';
    Dibujo.draw(c, { ...structuredClone(state.doc), objects: [structuredClone(o)] }, null, 0, null, null, { sinFondo: true }); const px = c.getContext('2d').getImageData(0, 0, W, H).data, b = Lienzo.caja(o, state.doc, W, H);
    let m = null; for (let X = Math.round(b.x - b.width * .4); X < b.x - b.width * .15; X++) { let n = 0, y0 = null, y1 = null; for (let Y = Math.round(b.y - b.height / 2); Y < b.y + b.height / 2; Y++) if (px[4 * (Y * W + X) + 3] > 200) { n++; y0 ??= Y; y1 = Y; } if (!m || n > m.n) m = { n, X, y0, y1 }; }
    const Y = Math.round((m.y0 + m.y1) / 2); let a = m.X, z = m.X; while (px[4 * (Y * W + a - 1) + 3] > 200) a--; while (px[4 * (Y * W + z + 1) + 3] > 200) z++;
    return { fx: (a + z) / 2 / W, fy: Y / H, ancho: (z - a + 1) / W };
  });
  const dosDedos = async (cx, cy, d0, d1) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - d0 / 2, y: cy, id: 1 }, { x: cx + d0 / 2, y: cy, id: 2 }] });
    for (let i = 1; i <= 10; i++) { const d = d0 + (d1 - d0) * i / 10; await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx - d / 2, y: cy, id: 1 }, { x: cx + d / 2, y: cy, id: 2 }] }); await page.waitForTimeout(20); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(450);
  };
  const enPantalla = (fx, fy) => page.evaluate(([fx, fy]) => { const r = art.getBoundingClientRect(); return [r.left + fx * r.width, r.top + fy * r.height, r.width]; }, [fx, fy]);
  let [px0, py0] = await enPantalla(palo.fx, palo.fy);
  await dosDedos(px0, py0, 40, 320);
  const z8 = await page.evaluate(() => ({ z: Detras.zoom().s, art: [art.width, art.height] }));
  assert.ok(Math.abs(z8.z - 8) < .05 && z8.art[0] === 1080 && z8.art[1] === 1350, 'dos dedos acercan a 8× y la vista se queda; acercada, el lienzo se dibuja a 1080: ' + JSON.stringify(z8));
  await page.evaluate(() => { const r = document.querySelector('#rail .detras-tam input'); r.value = String(Math.round(1000 * Math.log(3 / 2) / Math.log(40))); r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); });
  let [cx, cy, anchoPx] = await enPantalla(palo.fx, palo.fy);
  const medio = Math.min(30, palo.ancho * anchoPx * 1.1), tajo = []; for (let i = 0; i <= 12; i++) tajo.push([cx - medio + 2 * medio * i / 12, cy]);
  await trazo(tajo);
  const fino = await page.evaluate(() => ({ t: state.doc.objects[0].detras.trazos.at(-1), z: Detras.zoom().s }));
  assert.ok(fino.t.i === 0 && fino.t.b === 1 && fino.t.r < 2 && Math.abs(fino.z - 8) < .05, 'acercado, el pincel se mide en pantalla (r < 2 u), el trazo es literal y un dedo no mueve la vista: ' + JSON.stringify(fino));
  const CORTE = `([fx, fy, W, H, formato]) => { const o = state.doc.objects[0], d = { ...structuredClone(state.doc), format: formato, objects: [structuredClone(o)] }, c = document.createElement('canvas'); c.width = W; c.height = H; c.__capa = 'prueba:corte';
    Dibujo.draw(c, d, null, 0, null, null, { sinFondo: true }); const X = Math.round(fx * W), Y = Math.round(fy * H), px = c.getContext('2d').getImageData(X, Y - 10, 1, 21).data, m = Lienzo.mascara(o, d, W, H, null).getContext('2d').getImageData(X, Y - 10, 1, 21).data;
    const a = [], k = []; for (let i = 3; i < px.length; i += 4) { a.push(px[i]); k.push(m[i]); } return { capa: a, mascara: k }; }`;
  const corte = (W, H, f) => page.evaluate(([F, a]) => (0, eval)(F)(a), [CORTE, [palo.fx, palo.fy, W, H, f]]);
  const c1350 = await corte(1080, 1350, 0), c1920 = await corte(1080, 1920, 1);
  const angosto = k => k.filter(v => v > 128).length;
  assert.ok(c1350.capa[10] === 0 && c1350.capa[0] > 200 && c1350.capa[20] > 200 && c1350.mascara[10] === 255 && angosto(c1350.mascara) <= 5, 'el tajo fino sale en la salida a 1080 × 1350: corta la letra solo ahí: ' + JSON.stringify(c1350));
  assert.ok(c1920.mascara[10] === 255 && angosto(c1920.mascara) <= 5 && c1920.mascara[0] === 0 && c1920.mascara[20] === 0, 'y a 1080 × 1920, igual de fino: ' + JSON.stringify(c1920.mascara));
  // PUNTA: el pincel cae 64 px arriba del dedo
  await tecla('#rail [data-k=detras-punta]');
  [cx, cy] = await enPantalla(palo.fx, palo.fy - .01);
  await trazo([[cx, cy + 64], [cx + 6, cy + 64], [cx + 12, cy + 64]]);
  const punta = await page.evaluate(() => { const t = state.doc.objects[0].detras.trazos.at(-1); return Detras.desempaca(t.p)[0][1] / 1e4; });
  assert.ok(Math.abs(punta - (palo.fy - .01)) < .0015, 'con PUNTA el pincel va 64 px arriba del dedo: ' + JSON.stringify({ punta, buscado: palo.fy - .01 }));
  await tecla('#rail [data-k=detras-punta]');
  // doble toque con dos dedos: de vuelta a la pieza entera (y al lienzo de siempre)
  for (let k = 0; k < 2; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 170, y: 360, id: 1 }, { x: 230, y: 360, id: 2 }] }); await page.waitForTimeout(60); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(150); }
  await page.waitForTimeout(300);
  const z1 = await page.evaluate(() => ({ z: Detras.zoom().s, t: art.style.transform, w: art.width }));
  assert.ok(z1.z === 1 && !z1.t && z1.w < 1080, 'doble toque con dos dedos: la pieza entera otra vez: ' + JSON.stringify(z1));
  // el orden de los trazos (borrar, devolver encima, borrar otra vez) y una pieza de antes con iman:false (literal, igual
  // que con i:0: el núcleo al 100 %, la orilla suave en el radio)
  const datos = await page.evaluate(() => {
    const linea = (x0, y0, x1, y1) => { const p = []; for (let i = 0; i <= 20; i++) p.push([Math.round((x0 + (x1 - x0) * i / 20) * 1e4), Math.round((y0 + (y1 - y0) * i / 20) * 1e4)]); return Detras.empaca(p); };
    const W = 540, H = 675, o = structuredClone(state.doc.objects[0]), d = { ...structuredClone(state.doc), objects: [o] }, a = (m, x, y) => m[4 * (Math.round(y * H) * W + Math.round(x * W)) + 3];
    const mide = (id, det) => { o.id = id; o.detras = det; return Lienzo.mascara(o, d, W, H, photo).getContext('2d').getImageData(0, 0, W, H).data; };
    const m = mide('prueba-orden', { trazos: [{ r: 40, b: 1, i: 1, p: linea(.2, .5, .8, .5) }, { r: 40, b: 0, i: 0, p: linea(.5, .4, .5, .6) }, { r: 20, b: 1, i: 1, p: linea(.46, .5, .54, .5) }] });
    const vieja = mide('prueba-vieja', { iman: false, trazos: [{ r: 60, b: 1, p: linea(.2, .7, .8, .7) }] }), nueva = mide('prueba-nueva', { trazos: [{ r: 60, b: 1, i: 0, p: linea(.2, .7, .8, .7) }] });
    let dif = 0; for (let i = 3; i < vieja.length; i += 4) dif = Math.max(dif, Math.abs(vieja[i] - nueva[i]));
    const rp = 60 * Math.min(W, H) / 1000 / H;
    return { orden: [a(m, .3, .5), a(m, .5, .44), a(m, .5, .5)], dif, perfil: [0, .5, .7, 1, 1.25].map(f => a(vieja, .5, .7 + f * rp)) };
  });
  assert.deepEqual(datos.orden, [255, 0, 255], 'los trazos valen en su orden: borrar, devolver encima, borrar otra vez: ' + JSON.stringify(datos.orden));
  assert.ok(datos.dif === 0 && datos.perfil[0] === 255 && datos.perfil[1] === 255 && datos.perfil[2] === 255 && datos.perfil[3] > 40 && datos.perfil[3] < 215 && datos.perfil[4] === 0, 'una pieza de antes con iman:false: literal (igual que i:0), núcleo al 100 % y orilla suave en el radio: ' + JSON.stringify(datos));
  await tecla('#rail [data-k=detras-listo]');
  assert.ok(await page.evaluate(() => !Detras.activa() && !art.style.transform && Lienzo.ver == null), '✓ LISTO: la vista de siempre');
  step('REVELAR y DETRÁS: la fila de películas, LO PUESTO deja la foto, FOTO TAMBIÉN, deshacer y guardar; DETRÁS borra al 100 % (núcleo 255 con IMÁN), el editor muestra el resultado, no se mueve con la capa, DEVOLVER, ↶, VER, 8× con tajo fino en la salida (1350 y 1920), PUNTA, doble toque, el orden y las piezas de antes', { esquina: { sin: sin.esquina, puesto: puesto.esquina, todo: todo.esquina }, d1, d2, salida, nucleo, vista, z8, fino: fino.t.r, c1350: c1350.capa.join(','), datos });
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
  fs.writeFileSync(path.join(capturas, path.basename(capturas) === 'capturas-2' ? 'hoja-libre-2.jpg' : 'hoja-libre.jpg'), Buffer.from(jpg));
}

async function main() {
  const server = await serve(path.join(__dirname, '..', 'docs'));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await launch();
  const errors = [];
  try {
    await telefono(browser, origin, errors);
    await texto(browser, origin, errors);
    await revelarDetras(browser, origin, errors);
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
