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
//   4 · FORMA e IMAGEN al centro con su tira; CAPAS: la asa reordena (las demás abren lugar), el ojo oculta, doble toque
//       renombra; tocar la pieza cierra el panel
//   5 · plantilla: un adorno es su propia capa (se elige en CAPAS, se mueve, se oculta) y una letra propia vale solo
//       para su capa; las demás no se mueven solas
//   6 · proyecto: renombrar en la barra; cerrar y reabrir sale igual; uno de antes abre sin cambiar nada
//   7 · SACAR: su hoja con ABRIR EN ESTUDIO; la imagen lleva las capas libres (y la capa de CAPAS de la app también)
//   8 · el contrato: un módulo de prueba (PINCEL) agrega sin paso, su toca decide con holgura, DESHACER con la
//       herramienta tomada no deja pasos de más
//   9 · con ratón: asas de escala y de giro, rueda, flechas, Mayús+flechas al escribir, ⌘D, Supr y ⌘Z; el costo de
//       arrastrar una capa con efecto (CPU 4×)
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
// El módulo de prueba del contrato: un trazo con tecla PINCEL (no va en el repositorio de la app: solo aquí).
const MODULO = `() => {
  if (Lienzo.tipo('trazo')) return;
  Lienzo.registra('trazo', { nombre: 'TRAZO', tecla: 'PINCEL',
    crea: () => ({ trazos: [], grosor: 16 }),
    caja: c => { let m = 60; for (const t of c.trazos) for (const [x, y] of t) m = Math.max(m, Math.abs(x), Math.abs(y)); return { w: 2 * m, h: 2 * m }; },
    dibuja(k, c, t, en) { k.strokeStyle = c.color || en.paleta[1]; k.lineWidth = c.grosor; k.lineCap = 'round'; for (const tr of c.trazos) { k.beginPath(); tr.forEach(([x, y], i) => (i ? k.lineTo(x, y) : k.moveTo(x, y))); k.stroke(); } },
    toca(c, x, y, en, holgura) { window.__holgura = holgura; return c.trazos.some(tr => tr.some(([a, b]) => Math.hypot(a - x, b - y) <= c.grosor / 2 + holgura)); },
    alTecla(api) {
      const capa = api.agrega(Lienzo.crea('trazo'), { sinPaso: true }); let tr = null, primero = true;
      api.tomaGestos({ abajo(p) { if (primero) { api.paso(); primero = false; } tr = []; capa.trazos.push(tr); const l = api.aLocal(capa, p); tr.push([l.x, l.y]); api.repinta(); },
        mueve(p) { if (!tr) return; const l = api.aLocal(capa, p); tr.push([l.x, l.y]); api.repinta(); }, arriba() { tr = null; api.guarda(); } });
      window.__trazo = capa.id;
    },
    alSalir() { const c = Lienzo.api.capa(window.__trazo); if (c && !c.trazos.length) Lienzo.api.quita(c.id, { sinPaso: true }); },
  });
  drawRail();
}`;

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
  const tecla = async sel => { const b = await page.locator(sel).first().boundingBox(); assert.ok(b, 'a la vista: ' + sel); await toca(b.x + b.width / 2, b.y + b.height / 2); };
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
  assert.deepEqual(riel, ['TEXTO', 'FORMA', 'IMAGEN', 'FONDO', 'PIEZA'], 'el riel (sin módulo de trazo no hay PINCEL): ' + riel);
  const barra = await page.evaluate(() => ({ teclas: [...document.querySelectorAll('.barra button')].map(b => b.id), logo: !!document.querySelector('header img')?.offsetParent, estado: !!document.getElementById('status').offsetParent, capas: [...document.querySelectorAll('#editor button')].filter(b => /CAPAS/.test(b.textContent) && b.offsetParent).length }));
  assert.ok(!barra.logo && !barra.estado && barra.capas === 1, 'en el editor: sin logotipo ni línea de estado, y una sola cosa se llama CAPAS: ' + JSON.stringify(barra));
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
  assert.deepEqual(escribiendo.visibles, ['listo', 'alinea'], 'escribiendo solo quedan ✓ LISTO y la alineación: ' + escribiendo.visibles);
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
  const tiraTexto = await page.evaluate(() => [...document.querySelectorAll('#rail button')].map(x => x.dataset.k));
  await captura(page, 'tel-06-tira-texto');
  await tecla('#rail [data-k=soltar]');
  await tecla('#rail [data-k=forma]');
  await until(page, () => state.doc.objects.length === 2 && object()?.tipo === 'forma');
  const tiraForma = await page.evaluate(() => [...document.querySelectorAll('#rail button')].map(x => x.dataset.k));
  await page.waitForTimeout(150);
  await captura(page, 'tel-07-tira-forma');
  await tecla('#rail [data-k=soltar]');
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 200; const k = c.getContext('2d'); k.fillStyle = '#1e64c8'; k.fillRect(0, 0, 300, 200); k.fillStyle = '#f0c020'; k.beginPath(); k.arc(150, 100, 60, 0, 7); k.fill(); return c.toDataURL('image/png').split(',')[1]; });
  const elige = page.waitForEvent('filechooser');
  await tecla('#rail [data-k=imagen]');
  await (await elige).setFiles({ name: 'imagen.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await until(page, () => state.doc.objects.length === 3 && object()?.tipo === 'imagen' && !!Dibujo.imagen(object().fotoId));
  const tiraImagen = await page.evaluate(() => [...document.querySelectorAll('#rail button')].map(x => x.dataset.k));
  await page.waitForTimeout(250);
  await captura(page, 'tel-08-tira-imagen');
  assert.ok(tiraTexto[0] === 'soltar' && tiraTexto.includes('letra') && tiraTexto.includes('efecto') && !tiraTexto.includes('figura'), 'la tira del texto: ' + tiraTexto);
  assert.ok(tiraForma.includes('figura') && tiraForma.includes('contorno') && !tiraForma.includes('letra'), 'la tira de la forma: ' + tiraForma);
  assert.ok(!tiraImagen.includes('letra') && !tiraImagen.includes('figura') && tiraImagen.includes('opacidad') && tiraImagen.includes('candado'), 'la tira de la imagen: ' + tiraImagen);
  // un panel (OPACIDAD) se abre encima de la fila, ≤ 38 % del alto; tocar la pieza lo cierra
  await tecla('#rail [data-k=opacidad]');
  const panel = await page.evaluate(() => { const r = document.getElementById('mobileTools').getBoundingClientRect(), rail = document.getElementById('rail').getBoundingClientRect(); return { alto: Math.round(r.height), encima: r.bottom <= rail.top + 1, pct: +(r.height / innerHeight).toFixed(2) }; });
  assert.ok(panel.encima && panel.pct <= .38, 'el panel va encima de la fila y no pasa del 38 %: ' + JSON.stringify(panel));
  await page.locator('.opacidad input').evaluate(e => { e.value = '50'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  await until(page, () => object().opacidad === .5);
  await toca(r0.x + 20, r0.y + 20);
  assert.equal(await page.evaluate(() => panel), '', 'tocar la pieza cierra el panel');
  // CAPAS: reordenar con la asa (las demás abren lugar), ocultar, renombrar con doble toque
  await tecla('#verCapas');
  await until(page, () => document.querySelectorAll('.pila .capa-fila').length === 4);
  await page.waitForTimeout(300);
  const pila = await mandos(page);
  assert.deepEqual(pila.chicas, [], 'las filas de la pila: ojo, candado y asa de 44 px o más: ' + JSON.stringify(pila.chicas));
  await captura(page, 'tel-09-pila');
  const asa = await page.locator('.pila .capa-fila .asa').first().boundingBox(), alto = (await page.locator('.pila .capa-fila').first().boundingBox()).height + 4;
  const bajar = [[[asa.x + asa.width / 2, asa.y + asa.height / 2]]]; for (let s = 1; s <= 6; s++) bajar.push([[asa.x + asa.width / 2, asa.y + asa.height / 2 + alto * 1.1 * s / 6]]);
  const abren = await dedos(bajar, { antes: () => page.evaluate(() => [...document.querySelectorAll('.pila .capa-fila')].map(f => f.style.transform || '').filter(Boolean).length) });
  const orden = await page.evaluate(() => state.doc.objects.map(o => o.tipo));
  assert.ok(abren >= 2, 'mientras se arrastra, la fila sigue al dedo y la de al lado le abre lugar: ' + abren);
  assert.deepEqual(orden, ['texto', 'imagen', 'forma'], 'la asa baja la imagen un lugar: ' + orden);
  await page.locator('.pila .capa-fila .ojo').last().tap();
  await until(page, () => state.doc.objects[0].oculta === true);
  await page.locator('.pila .capa-fila .ojo').last().tap();
  await until(page, () => !state.doc.objects[0].oculta);
  const nombre = await page.locator('.pila .capa-fila', { hasText: 'IMAGEN' }).locator('.nombre').boundingBox();
  await toca(nombre.x + 20, nombre.y + nombre.height / 2, 60); await toca(nombre.x + 20, nombre.y + nombre.height / 2);
  await until(page, () => !!document.querySelector('.pila .nombre-campo'));
  await page.locator('.pila .nombre-campo').fill('MI FOTO'); await page.keyboard.press('Enter');
  await until(page, () => state.doc.objects.some(o => o.tipo === 'imagen' && o.nombre === 'MI FOTO'));
  step('FORMA e IMAGEN con su tira; un panel encima que se cierra al tocar la pieza; CAPAS reordena, oculta y renombra', { panel, abren, orden });

  // 6 · el proyecto: renombrar en la barra; cerrar y reabrir sale igual; uno de antes abre sin cambiar nada
  await tecla('#verCapas');
  await page.evaluate(() => { selected = null; info(); drawRail(); });
  await tecla('#docTitle');
  await page.locator('#nombreDoc').fill('CARTEL LIBRE'); await page.keyboard.press('Enter');
  await until(page, () => proyectos.get(state.id)?.nombre === 'CARTEL LIBRE' && document.getElementById('docTitle').textContent === 'CARTEL LIBRE');
  const idProy = await page.evaluate(() => state.id), docAntes = await page.evaluate(() => JSON.stringify(state.doc));
  await tecla('#back');
  await until(page, () => state.view === 'proyectos');
  await page.reload();
  await until(page, () => !document.body.dataset.cargando && state.view !== 'editor');
  await page.evaluate(i => abreProyecto(i), idProy);
  await until(page, i => state.view === 'editor' && state.id === i && !!Dibujo.imagen(state.doc.objects.find(o => o.tipo === 'imagen').fotoId), idProy);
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
  await tecla('#rail [data-k=letra]');
  await tecla('#mobileTools [data-k=op-3]');
  const letra = await page.evaluate(() => ({ propia: state.doc.objects.find(o => o.role === 'title').font, pieza: state.doc.style.font }));
  assert.ok(letra.propia === 2 && letra.pieza === piezaAntes, 'la letra elegida vale para esa capa y la de la pieza no cambia: ' + JSON.stringify({ ...letra, piezaAntes }));
  await tecla('#rail [data-k=soltar]');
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

  // 7 · SACAR: su hoja (con ABRIR EN ESTUDIO); la imagen lleva las capas libres
  await tecla('#back');
  await until(page, () => state.view === 'proyectos');
  await tecla('#lista .proyecto.nuevo');
  await until(page, () => state.view === 'home');
  await tecla('#enBlanco');
  await until(page, () => state.view === 'editor' && state.doc.objects.length === 0);
  await page.evaluate(() => { Riel.agrega(Object.assign(Lienzo.crea('forma', { figura: 'rect', color: '#ff0000' }, state.doc), { x: .25, y: .25, escala: .5 })); selected = null; drawRail(); });
  // (formato 9:16: la pieza usa todo el alto libre)
  await page.evaluate(() => { Tiras.selectFormat(1); });
  await page.waitForTimeout(300);
  const historia = await mandos(page);
  assert.ok(Math.abs(historia.arte.h - (historia.libre - 8)) <= 1, 'la pieza 9:16 usa todo el alto libre: ' + JSON.stringify(historia));
  await page.evaluate(() => { Tiras.selectFormat(0); });
  await tecla('#out');
  const hoja = await page.evaluate(() => [...document.querySelectorAll('#mobileTools button')].map(b => b.textContent));
  assert.ok(hoja.includes('ABRIR EN ESTUDIO') && hoja.includes('↓ AL CARRETE'), 'la hoja de SACAR: ' + hoja);
  const estudio = await page.locator('#aCapas').boundingBox();
  assert.ok(estudio.height >= 44 && estudio.width >= 44, 'ABRIR EN ESTUDIO mide 44 px');
  await captura(page, 'tel-12-sacar');
  await tecla('#sacarAhora');
  const dicho = await until(page, () => { const s = document.getElementById('status').textContent; return /EN EL CARRETE|NO SE GUARDÓ/.test(s) ? s : null; }, null, 60000);
  assert.match(dicho, /EN EL CARRETE · 1 ARCHIVO/, 'sale la imagen: ' + dicho);
  const salida = await page.evaluate(async () => {
    const lista = await flipCarrete.list(), f = await flipCarrete.get(lista[0].id), bm = await createImageBitmap(f.blob), c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const k = c.getContext('2d'); k.drawImage(bm, 0, 0);
    const en = (x, y) => [...k.getImageData(Math.round(x * c.width), Math.round(y * c.height), 1, 1).data.slice(0, 3)];
    return { w: c.width, h: c.height, forma: en(.25, .25), papel: en(.75, .75) };
  });
  assert.ok(salida.w === 1080 && salida.forma[0] > 240 && salida.forma[1] < 20 && salida.papel[0] > 230, 'la imagen sacada lleva la capa libre en su lugar: ' + JSON.stringify(salida));
  const enCapas = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 500; Dibujo.draw(c, state.doc, null, 0, null, null, { sinFondo: true }); const k = c.getContext('2d'); return { forma: [...k.getImageData(100, 125, 1, 1).data], fuera: k.getImageData(300, 375, 1, 1).data[3] }; });
  assert.ok(enCapas.forma[0] > 240 && enCapas.forma[3] === 255 && enCapas.fuera === 0, 'sin fondo (CAPAS de la app) la capa libre se dibuja y lo demás queda transparente: ' + JSON.stringify(enCapas));
  step('SACAR con ABRIR EN ESTUDIO; la salida y la capa de CAPAS llevan las capas libres; la 9:16 usa todo el alto', { historia: historia.arte, libre: historia.libre });

  // 8 · el contrato, con un módulo de prueba (PINCEL)
  await page.evaluate(() => { panel = ''; selected = null; drawRail(); });
  await page.evaluate((F) => (0, eval)(F)(), MODULO);
  const conPincel = await page.evaluate(() => [...document.querySelectorAll('#rail button')].map(b => b.textContent));
  assert.deepEqual(conPincel, ['TEXTO', 'FORMA', 'IMAGEN', 'PINCEL', 'FONDO', 'PIEZA'], 'con un tipo de trazo registrado aparece PINCEL en su lugar: ' + conPincel);
  const antes = await page.evaluate(() => ({ pasos: previous.length, capas: state.doc.objects.length }));
  await tecla('#rail [data-k=tipo-trazo]');
  const tomado = await page.evaluate(() => ({ pasos: previous.length, capas: state.doc.objects.length, tomado: Gestos.tomado() }));
  assert.ok(tomado.pasos === antes.pasos && tomado.capas === antes.capas + 1 && tomado.tomado, 'agregar con sinPaso no deja paso de deshacer: ' + JSON.stringify({ antes, tomado }));
  await tecla('#rail [data-k=listo-modulo]');
  assert.deepEqual(await page.evaluate(() => ({ pasos: previous.length, capas: state.doc.objects.length })), antes, 'al salir, el módulo quita su capa vacía sin dejar paso');
  await tecla('#rail [data-k=tipo-trazo]');
  const d0 = { x: r0.x + r0.w * .55, y: r0.y + r0.h * .45 }, d1 = { x: r0.x + r0.w * .85, y: r0.y + r0.h * .75 };
  await dedos(ruta(d0, d1, 10));
  const trazado = await page.evaluate(() => ({ pasos: previous.length, n: Lienzo.capaPorId(state.doc, window.__trazo)?.trazos.length }));
  assert.ok(trazado.n === 1 && trazado.pasos === antes.pasos + 1, 'el primer trazo da su paso (el del módulo): ' + JSON.stringify(trazado));
  // toca con holgura: sobre la tinta sí, en la esquina vacía de su caja no
  const toques = await page.evaluate(([a, b]) => {
    const R = art.getBoundingClientRect(), k = art.width / R.width, aL = p => [(p.x - R.left) * k, (p.y - R.top) * k], o = Lienzo.capaPorId(state.doc, window.__trazo);
    const en = p => Lienzo.toca(o, state.doc, art.width, art.height, ...aL(p), 22 * k), medio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, esquina = { x: b.x, y: a.y };
    return { tinta: en(medio), vacio: en(esquina), holgura: +window.__holgura.toFixed(1) };
  }, [d0, d1]);
  assert.ok(toques.tinta && !toques.vacio && toques.holgura > 0, 'el toca del tipo decide (con la holgura del dedo): ' + JSON.stringify(toques));
  // DESHACER con la herramienta tomada: el módulo quita su capa vacía sin dejar pasos de más
  await tecla('#rail [data-k=listo-modulo]');
  await tecla('#rail [data-k=tipo-trazo]');
  const conVacia = await page.evaluate(() => ({ pasos: previous.length, capas: state.doc.objects.length }));
  await tecla('#undo');
  const deshecho = await page.evaluate(() => ({ pasos: previous.length, futuro: future.length, trazos: state.doc.objects.filter(o => o.tipo === 'trazo').reduce((n, o) => n + o.trazos.length, 0), tomado: Gestos.tomado() }));
  assert.ok(deshecho.futuro === 1 && deshecho.pasos === conVacia.pasos - 1 && !deshecho.tomado && deshecho.trazos === 0, 'DESHACER con la herramienta tomada: un solo paso atrás (el del trazo), sin pasos de más: ' + JSON.stringify({ conVacia, deshecho }));
  await tecla('#redo');
  assert.ok(await page.evaluate(() => state.doc.objects.filter(o => o.tipo === 'trazo').length === 1 && state.doc.objects.find(o => o.tipo === 'trazo').trazos.length === 1), 'REHACER devuelve el trazo');
  step('el contrato: PINCEL aparece con su módulo, agrega y quita sin paso, su toca decide, DESHACER no deja pasos de más', { toques, deshecho });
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
  if (await page.evaluate(() => !!selected)) await page.click('#rail [data-k=soltar]');
  await page.click('#rail [data-k=forma]');
  await until(page, () => object()?.tipo === 'forma');
  await page.click('#rail [data-k=figura]');
  await page.waitForTimeout(200);
  await captura(page, 'compu-06-tira-forma');
  await page.click('#verCapas');
  await until(page, () => document.querySelectorAll('#deskPanel .pila .capa-fila').length >= 4);
  await page.waitForTimeout(300);
  await captura(page, 'compu-07-pila');
  await page.click('#out');
  await page.waitForTimeout(150);
  await captura(page, 'compu-09-sacar');
  await page.click('#back');
  await until(page, () => state.view === 'proyectos');
  await page.click('#lista .proyecto.nuevo');
  await until(page, () => state.view === 'home' && document.querySelectorAll('#gallery .card').length === 8);
  await page.locator('#gallery .card').nth(2).click();
  await until(page, () => state.view === 'editor' && state.doc.objects.some(o => o.role === 'title') && art.width > 100);
  await page.waitForTimeout(300);
  b = await caja(page, await page.evaluate(() => state.doc.objects.find(o => o.role === 'title').id));
  await arrastra({ x: b.x, y: b.y }, { x: b.x + 40, y: b.y - 140 });
  await page.waitForTimeout(250);
  await captura(page, 'compu-08-plantilla-capa-movida');
  step('con ratón: tira de la forma, CAPAS, SACAR y una plantilla con una capa movida');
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
