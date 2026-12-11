// ESTAMPILLA como capa de ESTUDIO (docs/estudio2/estampilla.js): todo lo que se diseña en el laboratorio de
// ESTAMPILLAS se hace dentro de ESTUDIO. Con el teléfono (395 × 821 y 360 × 640, toques de verdad):
//   1 · poner una plantilla en tres toques (PEGATINA › ESTAMPILLAS › la plantilla); sus pestañas y las de MÁS enseñan
//       fichas dibujadas; teclas ≥ 44 px, nada encimado, ninguna fila con desplazamiento lateral
//   2 · cambiar plantilla, franjas (y una franja suelta), papel (crema/negro, matasellos, desgaste) y forma cambia los
//       píxeles de la capa
//   3 · textos: doble toque sobre la estampilla abre sus campos con el que se tocó; escribir cambia la estampilla en
//       vivo; con el teclado abierto solo queda ese campo y la estampilla sigue a la vista
//   4 · foto: se elige del aparato, se imprime en las tintas dentro del recuadro (lo de fuera no cambia), de fondo y
//       sin imagen; también por el procesador; se guarda en el proyecto (flip-estudio2/fotos)
//   5 · pliego de cuatro (tocar una la elige; en ORDEN, arrastrar una sobre otra las cambia) y hoja de seis con el
//       dentado común (agujeros de verdad entre una y otra)
//   6 · recargar: el proyecto abre con su foto, sus textos y su pliego, igual
//   7 · salida al carrete: la estampilla a la resolución de salida (el dentado nítido, no una miniatura estirada)
//   8 · la colección de la v166 (tres diseños, uno con pliego) se lee entera; el pliego entra entero; GUARDAR la
//       añade al principio sin tocar las otras (byte a byte); USAR EN CÁMARA deja las dos llaves del CONTRATO §2;
//       Estampilla.entra(diseño) la pone al centro, elegida
//   9 · una capa del prototipo (solo `e`) abre igual: sus datos no cambian y se ve punto por punto como antes
//   (con FLIP_CAPTURAS=<carpeta> o un argumento, deja capturas)
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, PIXEL } = require('./lib/harness.cjs');
const { sirveRaiz } = require('./lib/raiz.cjs');

const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const capturas = process.argv[2] || process.env.FLIP_CAPTURAS ? path.resolve(process.argv[2] || process.env.FLIP_CAPTURAS) : null;
if (capturas) fs.mkdirSync(capturas, { recursive: true });
async function captura(page, nombre) {
  if (!capturas) return;
  await page.screenshot({ path: path.join(capturas, nombre + '.jpg'), type: 'jpeg', quality: 70, scale: 'css' });
}
async function until(page, fn, arg, timeout = 15000) {
  const began = Date.now();
  for (;;) {
    try { const value = await page.evaluate(fn, arg); if (value) return value; } catch (_) {}
    if (Date.now() - began > timeout) throw new Error('no se cumple a tiempo: ' + String(fn).slice(0, 160));
    await page.waitForTimeout(120);
  }
}

// La colección de la v166 (laboratorio.js): {id, t, nombre, design:{pliego, sel, stamps:[parámetros de ETIQUETA]}}.
function sello(o) {
  return Object.assign({ plantilla: 'DIAGONAL', formato: 'VERTICAL', papel: 'CREMA', foto: 'SI', mesa: 'NEGRA', borde: 'DIENTES', matasellos: 'SI', impresion: 'TINTAS', ventana: 'AUTO',
    paleta: 'ARCOIRIS', colores: null, desgaste: 65, nombre: 'Flipcolor', numero: 'T-120', valor: '27c', anio: '2026',
    arriba: 'CINTA DE VIDEO\nGRADO SUPERIOR\nBAJO RUIDO\nCOLOR BRILLANTE', renglones: 'ALTA FIDELIDAD\nSONIDO ESTÉREO\n2-4-6 HORAS\nTRES VELOCIDADES', lema: 'MÁS COLOR\nPARA TUS\nRECUERDOS', seed: 1374496523 }, o);
}
const COLECCION = [
  { id: 'emi1a2b3', t: 1765400000000, nombre: 'Cosmos', design: { pliego: '1', sel: 0, stamps: [sello({ plantilla: 'ESPACIO', paleta: 'NEON', nombre: 'Cosmos', numero: 'V-180' })] } },
  { id: 'emi4c5d6', t: 1765300000000, nombre: 'Marea', design: { pliego: '4', sel: 2, stamps: [
    sello({ plantilla: 'SOL', paleta: 'MAR', nombre: 'Marea' }), sello({ plantilla: 'CURVA', paleta: 'ATARDECER', papel: 'NEGRO', nombre: 'Nocturna', seed: 99 }),
    sello({ plantilla: 'HORIZONTE', paleta: 'OTONO', nombre: 'Valle', colores: ['#112233', '#445566', '#778899', '#aabbcc'], seed: 7 }), sello({ plantilla: 'PRISMA', paleta: 'NEON', nombre: 'Prisma', seed: 12 })] } },
  { id: 'emi7e8f9', t: 1765200000000, nombre: 'Solaria', design: { pliego: '1', sel: 0, stamps: [sello({ plantilla: 'SOL', paleta: 'ATARDECER', nombre: 'Solaria', matasellos: 'NO', desgaste: 20 })] } },
];

// ── en la página ──────────────────────────────────────────────────────────────────────────────────────────────────
// La capa elegida en px de pantalla.
const CAJA = () => {
  const o = object(); if (!o) return null;
  const r = art.getBoundingClientRect(), k = r.width / art.width, b = Lienzo.caja(o, state.doc, art.width, art.height);
  return { id: o.id, x: r.left + b.x * k, y: r.top + b.y * k, w: b.width * k, h: b.height * k, k };
};
// Un punto de la capa (en unidades desde su esquina de arriba) en px de pantalla (capa sin girar).
const PUNTO = ([ux, uy]) => {
  const o = object(), P = Estampillas.plano(o), r = art.getBoundingClientRect(), K = r.width / art.width, s = Lienzo.u(art.width, art.height) * (o.escala || 1);
  return { x: r.left + (o.x * art.width + (ux - P.W / 2) * s) * K, y: r.top + (o.y * art.height + (uy - P.H / 2) * s) * K };
};
// Los píxeles de la capa en el lienzo de la pieza (o de un rectángulo suyo, en unidades): para comparar.
const PIXELES = (rect, denso) => {
  const o = object(), P = Estampillas.plano(o), s = Lienzo.u(art.width, art.height) * (o.escala || 1), R = rect || { x: 0, y: 0, w: P.W, h: P.H };
  const x0 = Math.max(0, Math.round(o.x * art.width + (R.x - P.W / 2) * s)), y0 = Math.max(0, Math.round(o.y * art.height + (R.y - P.H / 2) * s));
  const w = Math.max(1, Math.min(art.width - x0, Math.round(R.w * s))), h = Math.max(1, Math.min(art.height - y0, Math.round(R.h * s)));
  const d = art.getContext('2d').getImageData(x0, y0, w, h).data, paso = denso ? 1 : Math.max(1, Math.floor(Math.sqrt(w * h / 6000))), v = [];
  for (let y = 0; y < h; y += paso) for (let x = 0; x < w; x += paso) { const i = (y * w + x) * 4; v.push(d[i], d[i + 1], d[i + 2]); }
  return v;
};
const difiere = (a, b) => { const n = Math.min(a.length, b.length); let s = 0; for (let i = 0; i < n; i++) s += Math.abs(a[i] - b[i]); return n ? s / n : 0; };
// Teclas visibles: las de menos de 44 px, las encimadas y las filas más anchas que su caja (desplazamiento lateral).
const GEOMETRIA = () => {
  const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !!el.offsetParent && r.bottom > 0 && r.top < innerHeight; };
  const teclas = [...document.querySelectorAll('#editor button, #editor [role=slider], #mobileTools button')].filter((b, i, l) => vis(b) && l.indexOf(b) === i);
  const chicas = teclas.map(b => { const r = b.getBoundingClientRect(); return { k: b.dataset.k || b.id || b.className, w: Math.round(r.width), h: Math.round(r.height) }; }).filter(x => x.w < 44 || x.h < 44);
  const encimados = [];
  for (let i = 0; i < teclas.length; i++) for (let j = i + 1; j < teclas.length; j++) {
    const A = teclas[i], B = teclas[j]; if (A.contains(B) || B.contains(A)) continue;
    const a = A.getBoundingClientRect(), c = B.getBoundingClientRect(), ox = Math.min(a.right, c.right) - Math.max(a.left, c.left), oy = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
    if (ox > 1 && oy > 1) encimados.push([A.dataset.k || A.id, B.dataset.k || B.id]);
  }
  const anchas = [...document.querySelectorAll('#rail .viva, #rail .pestanas, #rail .anadir, #mobileTools .rejilla, #mobileTools .est-franjas, #mobileTools .viva, .barra')].filter(vis).filter(f => f.scrollWidth > f.clientWidth + 1).map(f => f.className);
  const fuera = teclas.filter(b => { const r = b.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1; }).map(b => b.dataset.k || b.id);
  return { chicas, encimados, anchas, fuera, n: teclas.length };
};
// Las fichas de la fila (o de la hoja) que se ve: cuántas y cuántas están dibujadas (no lisas).
const FICHAS = sel => {
  const cs = [...document.querySelectorAll(sel)].filter(c => c.getBoundingClientRect().width > 0 && c.width > 4);
  const dibujadas = cs.filter(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let mn = 765, mx = 0; for (let i = 0; i < d.length; i += 4 * 7) { const s = d[i] + d[i + 1] + d[i + 2]; if (s < mn) mn = s; if (s > mx) mx = s; } return mx - mn > 60; });
  return { n: cs.length, dibujadas: dibujadas.length };
};

async function telefono(browser, origin, ancho, alto, { coleccion = false } = {}) {
  const context = await browser.newContext({ ...PIXEL, viewport: { width: ancho, height: alto }, acceptDownloads: true });
  if (coleccion) await context.addInitScript(texto => { if (!sessionStorage.getItem('prueba.sembrada')) { localStorage.setItem('flip.estampillas.coleccion', texto); sessionStorage.setItem('prueba.sembrada', '1'); } }, JSON.stringify(COLECCION));
  const page = await context.newPage();
  const errores = [];
  page.on('pageerror', e => errores.push(ancho + ': ' + String(e)));
  const cdp = await context.newCDPSession(page);
  const toca = async (x, y, espera = 260) => { await page.touchscreen.tap(x, y); await page.waitForTimeout(espera); };
  const tecla = async (sel, espera) => { await page.locator(sel).first().scrollIntoViewIfNeeded().catch(() => {}); const b = await page.locator(sel).first().boundingBox(); assert.ok(b, 'a la vista: ' + sel); await toca(b.x + b.width / 2, b.y + b.height / 2, espera); };
  const arrastra = async (de, a, n = 12) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: de.x, y: de.y, id: 1 }] });
    for (let s = 1; s <= n; s++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: de.x + (a.x - de.x) * s / n, y: de.y + (a.y - de.y) * s / n, id: 1 }] }); await page.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(300);
  };
  // (la pieza ya dibujada con lo último: sin cambios pendientes ni fichas por pintar)
  const quieta = async () => { await page.waitForTimeout(260); await until(page, () => !editorDirty && Estampillas.listo()); await page.waitForTimeout(160); await until(page, () => !editorDirty); };
  const fichasListas = (sel = '#rail canvas, #mobileTools canvas') => until(page, s => [...document.querySelectorAll(s)].filter(c => c.getBoundingClientRect().width > 0 && c.__quiere !== undefined).every(c => c.__sello === c.__quiere), sel, 20000);
  const geometria = async donde => { const g = await page.evaluate(GEOMETRIA); assert.deepEqual([g.chicas, g.encimados, g.anchas, g.fuera], [[], [], [], []], donde + ' (' + ancho + '): teclas ≥ 44 px, sin encimados ni filas con desplazamiento lateral: ' + JSON.stringify(g)); return g; };
  await page.goto(origin + '/docs/estudio2/');
  await until(page, () => !document.body.dataset.cargando && !document.getElementById('home').hidden, null, 20000);
  // dos dedos: de la separación d0 a d0 · factor, alrededor de c; antes(): con los dedos todavía puestos
  const pinza = async (c, d0, factor, antes = null) => {
    const p = d => [{ x: c.x - d / 2, y: c.y, id: 1 }, { x: c.x + d / 2, y: c.y, id: 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: p(d0).slice(0, 1) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: p(d0) });
    for (let s = 1; s <= 10; s++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: p(d0 * (1 + (factor - 1) * s / 10)) }); await page.waitForTimeout(24); }
    await page.waitForTimeout(120);
    const dicho = antes ? await antes() : null;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(300);
    return dicho;
  };
  return { context, page, errores, toca, tecla, arrastra, pinza, quieta, fichasListas, geometria };
}
// En blanco → PEGATINA → ESTAMPILLAS → la plantilla: cuántos toques.
async function ponPlantilla(t, nombre) {
  const { page, tecla } = t;
  await tecla('#enBlanco');
  await until(page, () => state.view === 'editor' && art.width > 100 && !!document.querySelector('#rail [data-k=pegatina]'));
  let toques = 0;
  await tecla('#rail [data-k=pegatina]'); toques++;
  await until(page, () => !!document.querySelector('.bj-cat[data-cat=estampillas]'));
  await tecla('.bj-cat[data-cat=estampillas]'); toques++;
  await until(page, n => !!document.querySelector('.bj-mini[aria-label="Estampilla ' + n + '"]'), nombre);
  await tecla('.bj-mini[aria-label="Estampilla ' + nombre + '"]'); toques++;
  await until(page, () => object()?.tipo === 'estampilla');
  return toques;
}
// Abre una pestaña de la capa (las de MÁS, por MÁS): deja su fila a la vista.
async function pestana(t, id) {
  const { page, tecla } = t;
  if (await page.locator('#mobileTools .hoja2').count()) await tecla('#mobileTools .hoja2 [data-k=cerrar]');
  const visible = await page.locator('#rail .pestanas [data-k="tab-' + id + '"]').count();
  if (visible) { await tecla('#rail .pestanas [data-k="tab-' + id + '"]'); return; }
  if (await page.locator('#rail [data-k=volver]').count()) await tecla('#rail [data-k=volver]');
  await tecla('#rail .pestanas [data-k="tab-mas"]');
  await tecla('#rail .viva [data-k="tab-' + id + '"]');
}

(async () => {
  const srv = await sirveRaiz();
  const browser = await launch();
  const errores = [];
  try {
    // ── 1 · poner; las pestañas; la geometría (395 × 821) ─────────────────────────────────────────────────────────
    const t = await telefono(browser, srv.url, 395, 821);
    const { page, tecla, toca, quieta, fichasListas, geometria } = t;
    const toques = await ponPlantilla(t, 'DIAGONAL');
    assert.ok(toques <= 3, 'una estampilla en la pieza en tres toques: ' + toques);
    const capa0 = await page.evaluate(() => structuredClone(object()));
    assert.equal(capa0.e.plantilla, 'DIAGONAL');
    assert.equal(capa0.x, .5); assert.equal(capa0.y, .5);
    await quieta(); await fichasListas();
    await captura(page, '395-01-puesta');
    const tabs = await page.evaluate(() => [...document.querySelectorAll('#rail .pestanas button')].map(b => b.dataset.k));
    assert.deepEqual(tabs, ['tab-plantilla', 'tab-textos', 'tab-franjas', 'tab-imagen', 'tab-papel', 'tab-mas'], 'sus pestañas: ' + tabs);
    await geometria('la estampilla elegida');
    // (la vuelta de las fichas: cuánto tarda cada una, mientras se recorren las pestañas)
    await page.evaluate(() => { window.__vueltas = []; const pinta = Fichas.paint; Fichas.paint = (...a) => { const t0 = performance.now(), n = pinta(...a); if (n) window.__vueltas.push(performance.now() - t0); return n; }; });
    const porPestana = {};
    for (const id of ['plantilla', 'franjas', 'imagen', 'papel', 'textos', 'pliego', 'forma', 'mover', 'guardar']) {
      await pestana(t, id);
      if (id === 'textos') { await until(page, () => !!document.querySelector('#mobileTools .hoja2 .est-textos')); await tecla('#mobileTools .hoja2 [data-k=cerrar]'); }
      await page.waitForTimeout(200); await fichasListas();
      const f = await page.evaluate(FICHAS, '#rail .viva canvas');
      porPestana[id] = f;
      assert.ok(f.n >= 1 && f.dibujadas === f.n, 'la fila de ' + id.toUpperCase() + ' enseña fichas dibujadas: ' + JSON.stringify(f));
      await geometria('la fila de ' + id.toUpperCase());
      await captura(page, '395-02-' + id);
    }
    // MÁS: siete teclas que caben (opacidad, detrás, en la pieza, PLIEGO, FORMA, MOVER, GUARDAR)
    if (await page.locator('#rail [data-k=volver]').count()) await tecla('#rail [data-k=volver]');
    const mas = await page.evaluate(() => [...document.querySelectorAll('#rail .viva button')].map(b => b.dataset.k));
    assert.deepEqual(mas.filter(k => k.startsWith('tab-')), ['tab-pliego', 'tab-forma', 'tab-mover', 'tab-guardar'], 'MÁS de la estampilla: ' + mas);
    await geometria('MÁS de la estampilla');
    const vueltas = await page.evaluate(() => { const l = window.__vueltas.slice().sort((a, b) => a - b); return { n: l.length, p95: +l[Math.floor(l.length * .95)].toFixed(1), max: +l[l.length - 1].toFixed(1), taller: Estampillas.estado().taller, delTaller: Estampillas.estado().delTaller }; });
    assert.ok(vueltas.taller === 'listo' && vueltas.delTaller > 10, 'las fichas de la estampilla se arman en el taller (otro hilo): ' + JSON.stringify(vueltas));
    assert.ok(vueltas.max <= 6, 'la vuelta de las fichas no pasa de 6 ms: ' + JSON.stringify(vueltas));
    step('una estampilla en tres toques; cada pestaña con fichas dibujadas; teclas ≥ 44 px, sin encimados ni desplazamiento lateral; fichas ≤ 6 ms por vuelta', { toques, vueltas, porPestana });

    // ── 1b · moverla o escalarla no vuelve a armar el sello ───────────────────────────────────────────────────────
    await quieta();
    const armadas = () => page.evaluate(() => Estampillas.estado().enVista);
    const h0 = await armadas(), c0 = await page.evaluate(CAJA);
    await t.arrastra({ x: c0.x, y: c0.y }, { x: c0.x + 40, y: c0.y + 30 });
    await quieta();
    const h1 = await armadas(), movida = await page.evaluate(() => object().x !== .5);
    assert.ok(movida && h1 === h0, 'moverla no la vuelve a armar: ' + JSON.stringify({ movida, h0, h1 }));
    const fuera = await page.evaluate(() => { const r = art.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * .9 }; });
    await t.pinza(fuera, 80, 1.12);
    await quieta();
    const h2 = await armadas();
    assert.equal(h2, h1, 'escalarla dentro de su escalón no la vuelve a armar');
    const enGesto = await t.pinza(fuera, 80, 1.6, () => page.evaluate(() => Estampillas.estado().enVista));
    await quieta();
    const h3 = await armadas();
    assert.ok(enGesto === h2 && h3 === h2 + 1, 'al pasar de escalón: con los dedos puestos sigue la de antes; al soltar, una sola vez: ' + JSON.stringify({ h2, enGesto, h3 }));
    await page.evaluate(() => { const o = object(); o.x = .5; o.y = .5; o.escala = 1; editorDirty = true; saved(); });
    step('moverla o escalarla no vuelve a armar el sello (caché por diseño y tamaño)', { h0, h1, h2, h3 });

    // ── 2 · cambiar plantilla, franjas, papel y forma cambia la capa ──────────────────────────────────────────────
    // (cuánto cambia la capa: el promedio y la parte de puntos que cambian mucho —un matasellos es poca tinta—)
    const cambia = async (que, accion, verifica) => {
      await quieta(); await page.evaluate(F => { window.__antes = (0, eval)(F)(null, true); }, PIXELES.toString());
      await accion(); await quieta();
      const r = await page.evaluate(F => { const a = window.__antes, b = (0, eval)(F)(null, true), n = Math.min(a.length, b.length); let s = 0, f = 0; for (let i = 0; i < n; i += 3) { const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); s += d; if (d > 60) f++; } return { d: +(s / n).toFixed(2), f: +(f / (n / 3)).toFixed(4) }; }, PIXELES.toString());
      if (verifica) assert.ok(await page.evaluate(verifica), que + ': el dato cambia');
      assert.ok(r.d > 3 || r.f > .0008, que + ' cambia los píxeles de la capa: ' + JSON.stringify(r));
      return r;
    };
    const cambios = {};
    await pestana(t, 'plantilla');
    cambios.plantilla = await cambia('PLANTILLA', () => tecla('#rail .viva [data-k="op-CURVA"]'), () => object().e.plantilla === 'CURVA');
    await pestana(t, 'franjas');
    cambios.franjas = await cambia('COLOR', () => tecla('#rail .viva [data-k="op-MAR"]'), () => object().e.paleta === 'MAR' && !object().e.colores);
    await tecla('#rail .viva [data-k=franjas]');
    await until(page, () => !!document.querySelector('#mobileTools .est-franjas'));
    await fichasListas(); await geometria('la hoja de cada franja');
    await captura(page, '395-03-franja');
    cambios.franja = await cambia('una franja', async () => { await tecla('#mobileTools .est-franjas [data-k=franja-1]'); await tecla('#mobileTools .est-hoja [data-k=tinta-1]'); },
      () => Array.isArray(object().e.colores) && object().e.colores[1].toLowerCase() === Dibujo.paletteOf(state.doc)[2].toLowerCase());
    await tecla('#mobileTools .hoja2 [data-k=cerrar]');
    await pestana(t, 'papel');
    cambios.papel = await cambia('PAPEL NEGRO', () => tecla('#rail .viva [data-k="papel-NEGRO"]'), () => object().e.papel === 'NEGRO');
    cambios.crema = await cambia('PAPEL CREMA', () => tecla('#rail .viva [data-k="papel-CREMA"]'), () => object().e.papel === 'CREMA');
    cambios.matasellos = await cambia('MATASELLOS', () => tecla('#rail .viva [data-k=matasellos]'), () => object().e.matasellos === 'NO');
    {
      const s = await page.locator('#rail .viva [role=slider]').boundingBox();
      cambios.desgaste = await cambia('DESGASTE', () => toca(s.x + 24, s.y + s.height / 2), () => object().e.desgaste <= 3);
    }
    await pestana(t, 'forma');
    cambios.forma = await cambia('FORMA CUADRADA', () => tecla('#rail .viva [data-k="op-f:CUADRADO"]'), () => object().e.formato === 'CUADRADO');
    cambios.borde = await cambia('RECTO', () => tecla('#rail .viva [data-k="op-b:RECTO"]'), () => object().e.borde === 'RECTO');
    await tecla('#rail .viva [data-k="op-b:DIENTES"]'); await tecla('#rail .viva [data-k="op-f:VERTICAL"]');
    step('plantilla, franjas, una franja, papel, matasellos, desgaste y forma cambian la capa', cambios);

    // ── 3 · textos: doble toque, en vivo, con el teclado abierto ──────────────────────────────────────────────────
    await pestana(t, 'plantilla'); await tecla('#rail .viva [data-k="op-DIAGONAL"]'); await quieta();
    const nombre = await page.evaluate(() => { const o = object(), P = Estampillas.plano(o), b = flipEtiqueta.hitBoxes(o.e, P.rects[0]).nombre; return { x: b.x + b.w * .3, y: b.y + b.h / 2, caja: b }; });
    const enNombre = await page.evaluate(PUNTO, [nombre.x, nombre.y]);
    const antesTexto = await page.evaluate(PIXELES, nombre.caja);
    await toca(enNombre.x, enNombre.y, 70); await toca(enNombre.x, enNombre.y, 400);
    const foco = await until(page, () => document.activeElement?.dataset?.k);
    assert.equal(foco, 'est-nombre', 'doble toque sobre el nombre: su campo, con el foco');
    const solo = await page.evaluate(() => [...document.querySelectorAll('.est-campo')].filter(c => c.getBoundingClientRect().height > 0).map(c => c.dataset.campo));
    assert.deepEqual(solo, ['nombre'], 'escribiendo, solo queda el campo que se escribe: ' + solo);
    await page.evaluate(() => document.activeElement.select()); await page.keyboard.type('Pruebita');
    await until(page, () => object().e.nombre === 'Pruebita');
    await quieta();
    const enVivo = difiere(antesTexto, await page.evaluate(PIXELES, nombre.caja));
    assert.ok(enVivo > 4, 'lo escrito se ve en la estampilla en vivo: ' + enVivo.toFixed(2));
    // el teclado abierto (la ventana se encoge): el campo y la estampilla siguen a la vista
    await page.setViewportSize({ width: 395, height: 430 }); await page.waitForTimeout(500); await quieta();
    const conTeclado = await page.evaluate(() => {
      const c = document.activeElement.getBoundingClientRect(), a = art.getBoundingClientRect(), o = object(), b = Lienzo.caja(o, state.doc, art.width, art.height), k = a.width / art.width;
      const top = a.top + (b.y - b.height / 2) * k, bot = a.top + (b.y + b.height / 2) * k, vis = Math.max(0, Math.min(bot, innerHeight) - Math.max(top, 0)) / (bot - top);
      return { campo: [Math.round(c.top), Math.round(c.bottom)], alto: innerHeight, estampilla: +vis.toFixed(2) };
    });
    assert.ok(conTeclado.campo[0] >= 0 && conTeclado.campo[1] <= conTeclado.alto && conTeclado.estampilla >= .9, 'con el teclado abierto el campo y la estampilla se ven: ' + JSON.stringify(conTeclado));
    await captura(page, '395-04-textos-teclado');
    await page.setViewportSize({ width: 395, height: 821 }); await page.waitForTimeout(300);
    // el renglón de abajo, por la hoja (pestaña TEXTOS)
    await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(150);
    await tecla('#mobileTools .hoja2 [data-k=cerrar]');
    await pestana(t, 'textos');
    await until(page, () => document.querySelectorAll('#mobileTools .est-campo').length === 7);
    await captura(page, '395-05-textos');
    await tecla('#mobileTools [data-k=est-lema]');
    await page.evaluate(() => document.activeElement.select()); await page.keyboard.type('hola\nmundo');
    await until(page, () => object().e.lema === 'HOLA\nMUNDO');
    await page.evaluate(() => document.activeElement.blur());
    await tecla('#mobileTools .hoja2 [data-k=cerrar]');
    step('textos: doble toque abre el campo tocado; en vivo; con el teclado abierto solo ese campo y la estampilla a la vista', { enVivo: +enVivo.toFixed(1), conTeclado });

    // ── 4 · foto impresa en las tintas ────────────────────────────────────────────────────────────────────────────
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 480; c.height = 360; const g = c.getContext('2d');
      const a = g.createLinearGradient(0, 0, 480, 360); a.addColorStop(0, '#0b1d6e'); a.addColorStop(.5, '#e8e2d0'); a.addColorStop(1, '#a3120e'); g.fillStyle = a; g.fillRect(0, 0, 480, 360);
      g.fillStyle = '#111'; for (let i = 0; i < 9; i++) g.fillRect(30 + i * 50, 40 + (i % 3) * 90, 22, 140);
      return c.toDataURL('image/png').split(',')[1];
    });
    await pestana(t, 'imagen');
    await fichasListas();
    const conMuestra = await page.evaluate(FICHAS, '#rail .viva canvas');
    const ventana = await page.evaluate(() => { const o = object(), P = Estampillas.plano(o), R = P.rects[0], it = flipEtiqueta.build(Math.round(P.W), Math.round(P.H), flipEtiqueta.clamp({ ...o.e, foto: 'SI', mesa: 'IMAGEN' }), { x: Math.round(R.x), y: Math.round(R.y), w: Math.round(R.w), h: Math.round(R.h) }); const b = it.window.box; it.over.width = it.patina.width = 0; return { donde: it.window.where, x: b.x + 2, y: b.y + 2, w: b.w - 4, h: b.h - 4 }; });
    assert.equal(ventana.donde, 'RECUADRO', 'DIAGONAL en papel crema: la foto va en el recuadro');
    const sinFoto = await page.evaluate(PIXELES, ventana), sinFotoTodo = await page.evaluate(PIXELES);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tecla('#rail .viva [data-k=foto]')]);
    await chooser.setFiles({ name: 'prueba.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    const fotoId = await until(page, () => object().e.fotoId, null, 20000);
    await until(page, () => Estampillas.estado().tintas && !!Dibujo.imagen(object().e.fotoId), null, 20000);
    await quieta(); await page.waitForTimeout(200); await quieta();
    const conFoto = await page.evaluate(PIXELES, ventana), conFotoTodo = await page.evaluate(PIXELES);
    const dentro = difiere(sinFoto, conFoto), todo = difiere(sinFotoTodo, conFotoTodo);
    assert.ok(dentro > 20, 'la foto impresa cambia el recuadro: ' + dentro.toFixed(1));
    assert.ok(todo < dentro / 2, 'y lo de fuera casi no: ' + todo.toFixed(1) + ' contra ' + dentro.toFixed(1));
    // en las tintas: la foto trae un rojo fuerte; las franjas son MAR (azules) y una tinta de la pieza: nada rojo
    const rojos = await page.evaluate(([F, R]) => { const v = (0, eval)(F)(R); let n = 0; for (let i = 0; i < v.length; i += 3) if (v[i] > 140 && v[i] > v[i + 1] + 70 && v[i] > v[i + 2] + 70) n++; return n / (v.length / 3); }, [PIXELES.toString(), ventana]);
    assert.ok(rojos < .02, 'la foto va en las tintas de la estampilla (sin el rojo de la foto): ' + rojos.toFixed(3));
    const guardada = await page.evaluate(async id => { const b = await flipProyectos.foto(id); return b ? b.size : 0; }, fotoId);
    assert.ok(guardada > 1000, 'la foto se guarda en el proyecto (flip-estudio2/fotos): ' + guardada);
    await fichasListas();
    const fichasFoto = await page.evaluate(FICHAS, '#rail .viva canvas');
    await captura(page, '395-06-foto');
    // DE FONDO y SIN IMAGEN cambian la capa; por el procesador también sale en tintas
    const deFondo = await cambia('DE FONDO', () => tecla('#rail .viva [data-k="op-FONDO"]'), () => object().e.ventana === 'FONDO' && object().e.foto === 'SI');
    const sinImagen = await cambia('SIN IMAGEN', () => tecla('#rail .viva [data-k="op-NO"]'), () => object().e.foto === 'NO' && !!object().e.fotoId);
    await tecla('#rail .viva [data-k="op-RECUADRO"]'); await quieta();
    const rutas = await page.evaluate(V => {
      const def = Lienzo.tipo('estampilla'), o = object(), P = Estampillas.plano(o), k = 1.21;
      const zona = q => { const c = document.createElement('canvas'); c.width = Math.round(P.W * k); c.height = Math.round(P.H * k); const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.scale(k, k); def.dibuja(g, q, 0, { vista: false }); return g.getImageData(Math.round(V.x * k), Math.round(V.y * k), Math.round(V.w * k), Math.round(V.h * k)).data; };
      const dif = (a, b) => { let s = 0, n = 0; for (let i = 0; i < a.length; i += 4) { s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); n += 3; } return s / n; };
      const sin = zona({ ...o, e: { ...o.e, foto: 'NO' } }), gpu = zona({ ...o, e: { ...o.e, ruta: 'gpu' } });
      flipEstampilla.ruta('cpu'); const cpu = zona({ ...o, e: { ...o.e, ruta: 'cpu' } }); flipEstampilla.ruta('gpu');
      return { gpu: +dif(sin, gpu).toFixed(1), cpu: +dif(sin, cpu).toFixed(1), gpuCpu: +dif(gpu, cpu).toFixed(1) };
    }, ventana);
    assert.ok(rutas.gpu > 20 && rutas.cpu > 20 && rutas.gpuCpu < rutas.cpu, 'sin gráfica la foto sigue impresa en sus tintas (por el procesador): ' + JSON.stringify(rutas));
    step('foto del aparato impresa en las tintas del recuadro; DE FONDO, SIN IMAGEN y por el procesador; guardada en el proyecto', { dentro: +dentro.toFixed(1), fuera: +todo.toFixed(1), rojos: +rojos.toFixed(3), deFondo, sinImagen, rutas, conMuestra, fichasFoto });

    // ── 5 · pliego de cuatro y hoja de seis ───────────────────────────────────────────────────────────────────────
    await pestana(t, 'pliego');
    await tecla('#rail .viva [data-k="pliego-4"]'); await quieta();
    let o = await page.evaluate(() => structuredClone(object()));
    assert.ok(o.pliego === '4' && o.mas.length === 3 && o.e.fotoId === fotoId, 'pliego de cuatro: ' + JSON.stringify({ pliego: o.pliego, mas: o.mas?.length }));
    assert.ok(o.mas.every(s => s.fotoId === fotoId), 'las nuevas del pliego llevan la misma foto');
    // tocar la tercera en la pieza la elige
    const tercera = await page.evaluate(() => { const P = Estampillas.plano(object()), r = P.rects[2]; return [r.x + r.w / 2, r.y + r.h * .85]; });
    const enTercera = await page.evaluate(PUNTO, tercera);
    await toca(enTercera.x, enTercera.y, 500);
    assert.equal(await page.evaluate(() => object().sel), 2, 'tocar una estampilla del pliego la elige');
    await pestana(t, 'plantilla');
    await tecla('#rail .viva [data-k="op-HORIZONTE"]');
    o = await page.evaluate(() => structuredClone(object()));
    assert.ok(o.mas[1].plantilla === 'HORIZONTE' && o.e.plantilla === 'DIAGONAL', 'la plantilla cambia solo la elegida: ' + [o.e.plantilla, ...o.mas.map(x => x.plantilla)]);
    await captura(page, '395-07-pliego-4');
    // ORDEN: arrastrar la elegida (la tercera) sobre la primera las cambia
    await pestana(t, 'pliego');
    await tecla('#rail .viva [data-k=orden]');
    await until(page, () => { const c = document.querySelector('[data-k=est-orden]'); return c && c.getBoundingClientRect().width > 50; });
    await page.waitForTimeout(300);
    const centros = await page.evaluate(() => { const c = document.querySelector('[data-k=est-orden]'), b = c.getBoundingClientRect(), P = Estampillas.plano(object()), k = b.width / P.W; return P.rects.map(r => ({ x: b.left + (r.x + r.w / 2) * k, y: b.top + (r.y + r.h / 2) * k })); });
    await geometria('la hoja ORDEN');
    await captura(page, '395-08-orden');
    const plantillas0 = [o.e.plantilla, ...o.mas.map(s => s.plantilla)];
    await t.arrastra(centros[2], centros[0]);
    o = await page.evaluate(() => structuredClone(object()));
    const plantillas1 = [o.e.plantilla, ...o.mas.map(s => s.plantilla)];
    assert.deepEqual(plantillas1, [plantillas0[2], plantillas0[1], plantillas0[0], plantillas0[3]], 'arrastrar una sobre otra las cambia de lugar: ' + plantillas1);
    assert.ok(!o.sel, 'y queda elegida la que se movió');
    await tecla('#mobileTools .hoja2 [data-k=cerrar]');
    // HOJA de seis
    await pestana(t, 'pliego');
    await tecla('#rail .viva [data-k="pliego-HOJA"]'); await quieta();
    const hoja = await page.evaluate(() => {
      const o = object(), P = Estampillas.plano(o), c = document.createElement('canvas'), k = 2; c.width = Math.round(P.W * k); c.height = Math.round(P.H * k);
      const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.scale(k, k); Lienzo.tipo('estampilla').dibuja(g, o, 0, { vista: false });
      const a = (x, y) => g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data[3];
      const S = P.hoja, R0 = P.rects[0], u = Math.min(R0.w, R0.h) / 100, nh = Math.max(3, Math.round(S.h / (5.6 * u))), sy = S.h / nh, j = Math.floor(nh / 2);
      return { n: P.rects.length, formatos: new Set([o.e, ...o.mas].map(s => s.formato)).size, agujero: a(S.x + R0.w, S.y + j * sy), papel: a(S.x + R0.w + R0.w * .5, S.y + R0.h * .5), entre: a(S.x + R0.w + .6 * u, S.y + (j + .5) * sy) };
    });
    assert.ok(hoja.n === 6 && hoja.formatos === 1, 'hoja de seis, del mismo formato: ' + JSON.stringify(hoja));
    assert.ok(hoja.agujero < 40 && hoja.papel === 255 && hoja.entre > 200, 'el dentado común: agujeros de verdad entre una y otra (se ve lo de abajo), papel entre agujero y agujero: ' + JSON.stringify(hoja));
    await captura(page, '395-09-hoja');
    step('pliego de cuatro (tocar elige, ORDEN cambia de lugar) y hoja de seis con el dentado común', { plantillas1, hoja });

    // ── 6 · recargar: abre igual ──────────────────────────────────────────────────────────────────────────────────
    await pestana(t, 'pliego'); await tecla('#rail .viva [data-k="pliego-4"]'); await quieta();
    await page.evaluate(() => { const o = object(); o.sel = 1; editorDirty = true; saved(); });
    await quieta();
    const antesRecarga = await page.evaluate(() => ({ capa: JSON.stringify(object()), id: state.id }));
    const pixAntes = await page.evaluate(PIXELES);
    await page.evaluate(() => persiste());
    await page.waitForTimeout(400);
    await page.reload();
    await until(page, () => !document.body.dataset.cargando, null, 20000);
    await until(page, () => state.view === 'editor' && state.doc.objects.some(x => x.tipo === 'estampilla'), null, 20000);
    await page.evaluate(id => { selected = state.doc.objects.find(x => x.tipo === 'estampilla').id; editorDirty = true; drawRail(); }, null);
    await until(page, () => Estampillas.estado().tintas && !!Dibujo.imagen(object().e.fotoId), null, 20000);
    await quieta(); await page.waitForTimeout(250); await quieta();
    const despuesRecarga = await page.evaluate(() => ({ capa: JSON.stringify(object()), id: state.id }));
    assert.deepEqual(despuesRecarga, antesRecarga, 'al recargar, la capa es la misma (foto, textos, pliego)');
    const recarga = difiere(pixAntes, await page.evaluate(PIXELES));
    assert.ok(recarga < 1.5, 'y se ve igual: ' + recarga.toFixed(2));
    const capaRecargada = JSON.parse(despuesRecarga.capa);
    const laEscrita = [capaRecargada.e, ...(capaRecargada.mas || [])].find(x => x.nombre === 'Pruebita');   // (ORDEN la llevó a otro lugar del pliego)
    assert.ok(laEscrita && laEscrita.lema === 'HOLA\nMUNDO' && laEscrita.fotoId === fotoId, 'textos y foto guardados: ' + JSON.stringify(laEscrita && { nombre: laEscrita.nombre, lema: laEscrita.lema, fotoId: laEscrita.fotoId }));
    step('recargar: la capa vuelve con su foto, sus textos y su pliego, y se ve igual', { recarga: +recarga.toFixed(2) });

    // ── 7 · salida al carrete: nítida ─────────────────────────────────────────────────────────────────────────────
    await pestana(t, 'pliego'); await tecla('#rail .viva [data-k="pliego-1"]'); await quieta();
    await page.evaluate(() => { const o = object(); o.escala = 2.5; o.x = .5; o.y = .5; state.doc.paleta = Dibujo.paletteOf(state.doc).slice(1); state.doc.paleta[0] = '#263fb7'; state.doc.fondo = { tipo: 'liso' }; editorDirty = true; saved(); });
    await quieta();
    await tecla('#soltarCapa');   // (soltar la capa: la cabecera vuelve a tener SACAR)
    await tecla('#out');
    const dicho = await until(page, () => { const s = document.getElementById('status').textContent; return /EN EL CARRETE|NO SE GUARDÓ/.test(s) ? s : null; }, null, 60000);
    assert.match(dicho, /EN EL CARRETE/, 'sale al carrete: ' + dicho);
    await page.evaluate(() => { selected = state.doc.objects.find(x => x.tipo === 'estampilla').id; drawRail(); });
    const nitida = await page.evaluate(async () => {
      const l = await flipCarrete.list(), f = await flipCarrete.get(l[0].id), bm = await createImageBitmap(f.blob), c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
      const g = c.getContext('2d'); g.drawImage(bm, 0, 0);
      const o = object(), P = Estampillas.plano(o), s = (c.width / 1000) * o.escala, y = Math.round(c.height / 2), x0 = Math.round(c.width / 2 - (P.W / 2) * s), x1 = Math.round(c.width / 2 - (P.W / 2 - P.m - 3.6 * P.rects[0].w / 100) * s);
      const lum = d => d[0] * .3 + d[1] * .59 + d[2] * .11;
      // (el borde del papel, en diez renglones: el salto más grande entre dos puntos vecinos, contra el salto entero del
      // fondo al papel)
      const sube = (gg, yy) => { const d = gg.getImageData(x0, yy, x1 - x0, 1).data, v = []; for (let i = 0; i < d.length; i += 4) v.push(lum(d.subarray(i, i + 3))); const lo = Math.min(...v), hi = Math.max(...v.slice(-12)); let m = 0; for (let i = 1; i < v.length; i++) m = Math.max(m, Math.abs(v[i] - v[i - 1])); return +(m / Math.max(1, hi - lo)).toFixed(2); };
      const filas = [-60, -45, -30, -15, 0, 15, 30, 45, 60, 75].map(dy => y + Math.round(dy * s));
      const out = filas.map(yy => sube(g, yy));
      // la misma, armada a menos de la mitad y estirada (lo que sería una miniatura estirada)
      const m = document.createElement('canvas'); m.width = Math.round(c.width / 2.6); m.height = Math.round(c.height / 2.6); m.getContext('2d').drawImage(c, 0, 0, m.width, m.height);
      const e = document.createElement('canvas'); e.width = c.width; e.height = c.height; const ge = e.getContext('2d'); ge.imageSmoothingEnabled = true; ge.drawImage(m, 0, 0, c.width, c.height);
      const est = filas.map(yy => sube(ge, yy));
      const med = a => a.slice().sort((p, q) => p - q)[a.length >> 1];
      return { w: c.width, h: c.height, subida: med(out), estirada: med(est), salida: Estampillas.estado().salidas.find(x => Math.abs(x.ppu - s) < .01) || null, ppu: s };
    });
    assert.ok(nitida.w === 1080 && nitida.salida && nitida.salida.res >= nitida.ppu - 1e-6, 'la estampilla se arma a la resolución de salida: ' + JSON.stringify(nitida));
    assert.ok(nitida.subida >= .18 && nitida.subida >= nitida.estirada * 1.8, 'el dentado sale nítido: el borde salta de un punto al siguiente (' + nitida.subida + ' del salto entero; una miniatura estirada, ' + nitida.estirada + ')');
    assert.equal(await page.evaluate(() => typeof window.flipPapel), 'undefined', 'papel dibujado fijo: no carga el papel que se inclina');
    await captura(page, '395-10-salida');
    step('la salida al carrete arma la estampilla a 1080 (no una miniatura estirada): el dentado nítido', nitida);

    // ── 9 · una capa del prototipo abre igual ─────────────────────────────────────────────────────────────────────
    const proto = await page.evaluate(async () => {
      const e = { plantilla: 'HORIZONTE', paleta: 'ARCOIRIS', formato: 'VERTICAL', papel: 'CREMA', borde: 'DIENTES', matasellos: 'SI', desgaste: 65, nombre: 'Valle', seed: 424242, foto: 'NO', mesa: 'IMAGEN', impresion: 'TINTAS' };
      const capa = { e, tipo: 'estampilla', id: 'c-proto-1', x: .5, y: .5, escala: 1, giro: 0 };
      const doc = { style: { ...Dibujo.identity('EN BLANCO', 0), layout: 7, edition: 0, effect: 0, motion: 0, finish: 0 }, format: 0, locks: {}, objects: [capa], round: 0, photoMeta: null, paleta: ['#f3eedd', '#171b12', '#e7442c', '#263fb7', '#dbef81'], fondo: { tipo: 'liso' }, adornos: false };
      const id = flipProyectos.nuevoId(), ahora = Date.now();
      await flipProyectos.guarda({ id, v: 1, nombre: 'PROTO', nombrado: true, creado: ahora, cambiado: ahora, doc, fotoId: null, word: '', meta: null, pick: 0, versions: [], pos: 0, sheet: false, ui: null, pasado: [], futuro: [] });
      proyectos.set(id, await flipProyectos.lee(id));
      await abreProyecto(id);
      selected = null; editorDirty = true; drawRail();
      return { id, antes: JSON.stringify(capa) };
    });
    await quieta(); await page.waitForTimeout(300); await quieta();
    const igual = await page.evaluate(() => {
      const o = state.doc.objects[0], ahora = JSON.stringify(o);
      // lo que pintaba el prototipo (estampilla.js de 38786c4): armada al escalón de 2 y estirada a su caja
      const ppu = 1.37, res = Math.max(.25, Math.min(2, 2 ** Math.ceil(Math.log2(ppu)))), a = .6, largo = 560, w = largo * a, h = largo, m = Math.min(w, h) * .08, W = w + 2 * m, H = h + 2 * m;
      const c1 = document.createElement('canvas'); c1.width = Math.round(W * res); c1.height = Math.round(H * res);
      const item = flipEtiqueta.build(c1.width, c1.height, flipEtiqueta.clamp({ ...o.e, foto: 'NO', mesa: 'IMAGEN' }), { x: Math.round(m * res), y: Math.round(m * res), w: Math.round(w * res), h: Math.round(h * res) });
      FlipSello.compose(c1.getContext('2d'), item, c1.width, c1.height);
      const pinta = fn => { const c = document.createElement('canvas'); c.width = 600; c.height = 900; c.__vista = true; const g = c.getContext('2d'); g.translate(300, 450); g.scale(ppu, ppu); fn(g); return g.getImageData(0, 0, 600, 900).data; };
      const A = pinta(g => { g.imageSmoothingEnabled = true; g.drawImage(c1, -W / 2, -H / 2, W, H); }), B = pinta(g => Lienzo.tipo('estampilla').dibuja(g, o, 0, { vista: true }));
      let dif = 0; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) dif++;
      return { ahora, dif };
    });
    assert.equal(igual.ahora, proto.antes, 'la capa del prototipo no cambia al abrir y dibujarse');
    assert.equal(igual.dif, 0, 'y en el editor se ve punto por punto como en el prototipo');
    step('una capa del prototipo (solo e) abre igual: datos intactos, idéntica punto por punto');
    errores.push(...t.errores);
    await t.context.close();

    // ── 8 · la colección de la v166; GUARDAR; Estampilla.entra; USAR EN CÁMARA ───────────────────────────────────
    const u = await telefono(browser, srv.url, 395, 821, { coleccion: true });
    const crudo0 = await u.page.evaluate(() => localStorage.getItem('flip.estampillas.coleccion'));
    assert.equal(crudo0, JSON.stringify(COLECCION));
    await u.tecla('#enBlanco');
    await until(u.page, () => state.view === 'editor' && art.width > 100 && !!document.querySelector('#rail [data-k=pegatina]'));
    await u.tecla('#rail [data-k=pegatina]'); await u.tecla('.bj-cat[data-cat=estampillas]');
    await u.fichasListas();
    const mias = await u.page.evaluate(() => { const h = [...document.querySelectorAll('.bj-hoja h3')].find(x => x.textContent === 'MIS ESTAMPILLAS'); return [...h.nextElementSibling.querySelectorAll('.bj-mini')].map(b => b.title); });
    assert.deepEqual(mias, ['COSMOS', 'MAREA', 'SOLARIA'], 'MIS ESTAMPILLAS: las tres de la colección, la más nueva primero: ' + mias);
    await u.geometria('la categoría ESTAMPILLAS con MIS ESTAMPILLAS');
    await captura(u.page, '395-11-mis-estampillas');
    await u.tecla('.bj-mini[aria-label="Estampilla MAREA"]');
    const marea = await until(u.page, () => object()?.tipo === 'estampilla' && structuredClone(object()));
    assert.ok(marea.pliego === '4' && marea.sel === 2 && [marea.e, ...marea.mas].map(s => s.plantilla).join() === 'SOL,CURVA,HORIZONTE,PRISMA', 'un diseño con pliego entra entero: ' + JSON.stringify({ pliego: marea.pliego, sel: marea.sel }));
    assert.deepEqual(marea.mas[1].colores, ['#112233', '#445566', '#778899', '#aabbcc'], 'con sus franjas propias');
    await u.quieta();
    await captura(u.page, '395-12-marea');
    // GUARDAR en MIS ESTAMPILLAS: una cuarta, al principio; las tres de antes, byte a byte
    await pestana(u, 'plantilla'); await u.tecla('#rail .viva [data-k="op-ESCALON"]');
    await pestana(u, 'guardar');
    await u.fichasListas();
    await u.geometria('GUARDAR');
    await captura(u.page, '395-13-guardar');
    await u.tecla('#rail .viva [data-k=guardar-mias]');
    const crudo1 = await until(u.page, c0 => { const c = localStorage.getItem('flip.estampillas.coleccion'); return c !== c0 && c; }, crudo0);
    const lista1 = JSON.parse(crudo1);
    assert.equal(lista1.length, 4, 'hay una cuarta');
    assert.ok(crudo1.endsWith(crudo0.slice(1)) && crudo1.startsWith('[' + JSON.stringify(lista1[0]) + ','), 'las tres de antes siguen byte a byte (lo nuevo va al principio, como en el laboratorio)');
    assert.deepEqual(Object.keys(lista1[0]), ['id', 't', 'nombre', 'design'], 'con la forma del laboratorio: ' + Object.keys(lista1[0]));
    assert.ok(typeof lista1[0].id === 'string' && Number.isFinite(lista1[0].t) && lista1[0].design.pliego === '4' && lista1[0].design.stamps.length === 4 && lista1[0].design.stamps[2].plantilla === 'ESCALON', 'el diseño entero, con lo cambiado');
    const claves = Object.keys(COLECCION[0].design.stamps[0]).sort().join();
    assert.ok(lista1[0].design.stamps.every(s => Object.keys(s).sort().join() === claves && !('fotoId' in s)), 'cada estampilla con los parámetros de ETIQUETA (los mismos del laboratorio)');
    // Estampilla.entra(diseño)
    const entro = await u.page.evaluate(d => { const n = state.doc.objects.length, c = Estampilla.entra(d); return c && { n: state.doc.objects.length - n, elegida: selected === c.id, x: c.x, y: c.y, plantilla: c.e.plantilla, pliego: c.pliego || '1' }; }, COLECCION[2].design);
    assert.deepEqual(entro, { n: 1, elegida: true, x: .5, y: .5, plantilla: 'SOL', pliego: '1' }, 'Estampilla.entra: la capa al centro y elegida');
    assert.equal(await u.page.evaluate(() => Estampilla.entra({ stamps: [] })), null, 'Estampilla.entra con un diseño vacío: nada');
    // USAR EN CÁMARA (CONTRATO §2)
    await u.page.route(r => new URL(r).pathname === '/docs/', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>app</title>' }));
    await u.page.evaluate(id => { selected = id; drawRail(); }, await u.page.evaluate(() => state.doc.objects[0].id));
    await pestana(u, 'guardar');
    await u.tecla('#rail .viva [data-k=a-camara]', 50);
    await u.page.waitForURL(r => new URL(r).pathname === '/docs/', { timeout: 15000 });
    const camara = await u.page.evaluate(() => ({ entra: sessionStorage.getItem('flip.camara.entra'), d: JSON.parse(localStorage.getItem('flip.estampillas.camara')), cole: localStorage.getItem('flip.estampillas.coleccion') }));
    assert.equal(camara.entra, '{"que":"print-tuya"}', 'sessionStorage flip.camara.entra');
    assert.ok(camara.d && camara.d.pliego === '4' && camara.d.stamps.length === 4 && camara.d.stamps.every(s => Object.keys(s).sort().join() === claves) && Number.isInteger(camara.d.sel), 'flip.estampillas.camara con la forma de laboratorio.js: ' + JSON.stringify(camara.d && { pliego: camara.d.pliego, sel: camara.d.sel, n: camara.d.stamps.length }));
    assert.equal(camara.cole, crudo1, 'USAR EN CÁMARA no toca la colección');
    step('la colección de la v166 se lee entera; GUARDAR añade sin tocar (byte a byte); Estampilla.entra; USAR EN CÁMARA deja las dos llaves', { mias, entro, camara: { entra: camara.entra, pliego: camara.d.pliego } });
    errores.push(...u.errores);
    await u.context.close();

    // ── 360 × 640: lo mismo cabe ──────────────────────────────────────────────────────────────────────────────────
    const v = await telefono(browser, srv.url, 360, 640);
    const toques360 = await ponPlantilla(v, 'SOL');
    assert.ok(toques360 <= 4, 'a 360 px, en cuatro toques o menos: ' + toques360);
    await v.quieta(); await v.fichasListas();
    await v.geometria('360: la estampilla elegida');
    const fichas360 = {};
    for (const id of ['plantilla', 'franjas', 'imagen', 'papel', 'textos', 'pliego', 'forma', 'mover', 'guardar']) {
      await pestana(v, id);
      if (id === 'textos') {
        await until(v.page, () => !!document.querySelector('#mobileTools .hoja2 .est-textos'));
        await v.geometria('360: la hoja TEXTOS');
        await captura(v.page, '360-textos-hoja');
        await v.tecla('#mobileTools .hoja2 [data-k=cerrar]');
      }
      await v.page.waitForTimeout(200); await v.fichasListas();
      fichas360[id] = await v.page.evaluate(FICHAS, '#rail .viva canvas');
      assert.ok(fichas360[id].n >= 1 && fichas360[id].dibujadas === fichas360[id].n, '360: la fila de ' + id + ' con fichas dibujadas: ' + JSON.stringify(fichas360[id]));
      await v.geometria('360: la fila de ' + id.toUpperCase());
      await captura(v.page, '360-' + id);
    }
    if (await v.page.locator('#rail [data-k=volver]').count()) await v.tecla('#rail [data-k=volver]');
    await v.geometria('360: MÁS');
    await captura(v.page, '360-mas');
    // doble toque y teclado a 360 × 640 (el teclado deja ~330 px)
    await pestana(v, 'pliego'); await v.tecla('#rail .viva [data-k="pliego-2"]'); await v.quieta();
    const n360 = await v.page.evaluate(() => { const o = object(), P = Estampillas.plano(o), b = flipEtiqueta.hitBoxes(o.mas[0], P.rects[1]).numero; return [b.x + b.w * .4, b.y + b.h / 2]; });
    const p360 = await v.page.evaluate(PUNTO, n360);
    await v.toca(p360.x, p360.y, 70); await v.toca(p360.x, p360.y, 400);
    assert.equal(await until(v.page, () => document.activeElement?.dataset?.k), 'est-numero', '360: doble toque sobre el número de la segunda: su campo');
    assert.equal(await v.page.evaluate(() => object().sel), 1, '360: y la segunda queda elegida');
    await v.page.setViewportSize({ width: 360, height: 330 }); await v.page.waitForTimeout(500); await v.quieta();
    const teclado360 = await v.page.evaluate(() => {
      const c = document.activeElement.getBoundingClientRect(), a = art.getBoundingClientRect(), o = object(), b = Lienzo.caja(o, state.doc, art.width, art.height), k = a.width / art.width;
      const top = a.top + (b.y - b.height / 2) * k, bot = a.top + (b.y + b.height / 2) * k;
      return { campo: [Math.round(c.top), Math.round(c.bottom)], alto: innerHeight, estampilla: +(Math.max(0, Math.min(bot, innerHeight) - Math.max(top, 0)) / (bot - top)).toFixed(2) };
    });
    assert.ok(teclado360.campo[1] <= teclado360.alto && teclado360.estampilla >= .9, '360: con el teclado abierto el campo y la estampilla se ven: ' + JSON.stringify(teclado360));
    await captura(v.page, '360-teclado');
    step('360 × 640: en ' + toques360 + ' toques; fichas dibujadas en cada pestaña; teclas ≥ 44 px; doble toque y teclado', { fichas360, teclado360 });
    errores.push(...v.errores);
    await v.context.close();

    assert.deepEqual(errores, [], 'sin errores en la página');
    step('sin errores en la página');
  } finally {
    await browser.close();
    await srv.cierra();
  }
})().catch(err => { console.error(err); process.exit(1); });
