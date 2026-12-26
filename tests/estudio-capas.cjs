'use strict';
// ESTUDIO único · pieza C (docs/estudio2: texturas-estudio.js, letras-capas.js, bordes-texto.js, salida-grande.js): lo que
// CAPAS permitía y faltaba en la página de ESTUDIO, con toques de verdad (pantalla táctil a 395 × 821 y 360 × 640).
//   a · las TEXTURAS DEL ESCÁNER (flip-texturas, sembradas con el escritor de la app, docs/texturas.js) como FONDO: la
//       repetida en mosaico (ESCALA cambia la tesela), la página como foto; por la interfaz y por contrato; sobreviven a
//       recargar y a que el ESCÁNER las borre; sin texturas no hay pestaña, y la base no se crea si no existía
//   b · como CAPA (hoja de FOTO › TEXTURAS) y como PINCEL (punta TEXTURA: los píxeles cambian, un paso de deshacer)
//   c · las cinco letras de CAPAS (PIXEL, VIDEO, SERIF, LECTURA, BOOM): fichas dibujadas y distintas, se piden solo al
//       verse o elegirse, el texto cambia; el parecido contra flipLetras (lo que pintaba CAPAS), medido
//   d · CONTORNO, PLACA, SOMBRA y DOBLE: cambian los píxeles y se quitan (un paso cada uno); una capa sin esos campos se
//       dibuja idéntica a como la dibuja el tipo de siempre; `deCapas` no se dibuja y viaja al duplicar, guardar y reabrir
//   e · SACAR con PIEZA › TAMAÑO › MÁXIMO: a la medida de la foto (3000 px de lado mayor; 4096 de tope), de fábrica la
//       de siempre, recordado en el proyecto; si el lienzo grande falla, sale la de siempre con aviso
//   f · las cuatro pieles × 395 y 360 en cada estado nuevo: teclas ≥ 44, nada encimado, sin desplazamiento lateral
//   FLIP_URL no hace falta: levanta su propio servidor.
const assert = require('node:assert/strict');
const { launch } = require('./lib/harness.cjs');
const { sirveRaiz } = require('./lib/raiz.cjs');

const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const PIELES = [['interfaz', 'claro'], ['interfaz', 'oscuro'], ['objeto', 'claro'], ['objeto', 'oscuro']];
const TOQUES = {};   // lo que cuesta cada cosa nueva (toques + deslizamientos), para el reporte

// (las de tests/estudio-uno.cjs) las teclas visibles: tamaño y encimados; y lo que se corre de lado
function TECLAS() {
  const vis = n => { if (!n.getClientRects().length) return false; const s = getComputedStyle(n); if (s.visibility === 'hidden' || +s.opacity === 0) return false; const r = n.getBoundingClientRect(); return r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const recorta = n => { let r = n.getBoundingClientRect(), l = r.left, t = r.top, d = r.right, b = r.bottom; for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowY + s.overflowX)) { const q = p.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); d = Math.min(d, q.right); b = Math.min(b, q.bottom); } } return { l, t, d, b, w: d - l, h: b - t, entero: d - l >= r.width - .5 && b - t >= r.height - .5 }; };
  const nodos = [...document.querySelectorAll('#editor button, #editor [role=slider], #home button, header a')].filter(vis);
  const cajas = nodos.map(n => ({ n, k: (n.dataset.k || n.id || n.getAttribute('aria-label') || n.className || '').slice(0, 40), r: n.getBoundingClientRect(), c: recorta(n) })).filter(x => x.c.w > 1 && x.c.h > 1);
  const chicas = cajas.filter(x => x.c.entero && (x.r.width < 43.5 || x.r.height < 43.5)).map(x => x.k + ' ' + Math.round(x.r.width) + '×' + Math.round(x.r.height));
  const encima = [];
  for (let i = 0; i < cajas.length; i++) for (let j = i + 1; j < cajas.length; j++) {
    const a = cajas[i], b = cajas[j]; if (a.n.contains(b.n) || b.n.contains(a.n)) continue;
    const w = Math.min(a.c.d, b.c.d) - Math.max(a.c.l, b.c.l), h = Math.min(a.c.b, b.c.b) - Math.max(a.c.t, b.c.t);
    if (w > 1 && h > 1) encima.push(a.k + ' × ' + b.k);
  }
  return { n: cajas.length, chicas, encima };
}
function LATERAL() {
  const out = [];
  for (const el of document.querySelectorAll('.barra, #rail, #rail *, #mobileTools, #mobileTools *, #deskPanel *')) {
    if (!el.getClientRects().length || el.clientWidth < 2) continue;
    const s = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 1 && /(auto|scroll)/.test(s.overflowX)) out.push((el.id || el.className || el.tagName).toString().slice(0, 40));
  }
  for (const b of document.querySelectorAll('#rail button, #mobileTools button, .barra button')) { if (!b.getClientRects().length) continue; const r = b.getBoundingClientRect(); if (r.width > 1 && (r.left < -1 || r.right > innerWidth + 1)) out.push('fuera: ' + (b.dataset.k || b.id)); }
  return out;
}
// La firma de lo que se ve: la pieza dibujada a 540 × 675 (o la de `doc`), en un número.
const HUELLA = `(doc, sinFondo) => { const d = doc || state.doc, c = document.createElement('canvas'); c.width = 540; c.height = Math.round(540 / Dibujo.formats[d.format][2]); c.__capa = 'prueba:huella'; Dibujo.draw(c, d, null, 0, null, null, sinFondo ? { sinFondo: true } : undefined); const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 2166136261 >>> 0; for (let i = 0; i < px.length; i++) h = Math.imul(h ^ px[i], 16777619) >>> 0; c.width = 0; return h; }`;
// Siembra dos texturas con el escritor de la app (docs/texturas.js): una REPETIDA (tablero 256 px, dos tintas) y una
// PÁGINA (600 × 800, papel claro con un cuadro azul al centro).
const TINTAS = { claro: [217, 178, 106], oscuro: [122, 62, 29], papel: [232, 226, 207], azul: [29, 63, 122] };
async function siembra(page, origen) {
  await page.addScriptTag({ url: origen + '/docs/texturas.js' });
  return page.evaluate(async T => {
    const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
    const tile = document.createElement('canvas'); tile.width = 256; tile.height = 256; const g = tile.getContext('2d');
    g.fillStyle = hex(T.claro); g.fillRect(0, 0, 256, 256); g.fillStyle = hex(T.oscuro); for (let y = 0; y < 256; y += 32) for (let x = (y / 32) % 2 * 32; x < 256; x += 64) g.fillRect(x, y, 32, 32);
    const hoja = document.createElement('canvas'); hoja.width = 600; hoja.height = 800; const k = hoja.getContext('2d');
    k.fillStyle = hex(T.papel); k.fillRect(0, 0, 600, 800); k.fillStyle = hex(T.azul); k.fillRect(150, 250, 300, 300);
    const b1 = await new Promise(ok => tile.toBlob(ok, 'image/png')), b2 = await new Promise(ok => hoja.toBlob(ok, 'image/png'));
    return { tela: await flipTexturas.add({ blob: b1, continua: true, nombre: 'TELA' }), hoja: await flipTexturas.add({ blob: b2, cruda: b2, continua: false, nombre: 'HOJA' }) };
  }, TINTAS);
}
// ¿Qué tanto del lienzo de la pieza tiene una tinta? (fracción de muestras a menos de 40 de ella)
const CUANTO = `(rgb) => { const c = document.getElementById('art'), px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, s = 0; for (let i = 0; i < px.length; i += 4 * 97) { s++; if (Math.abs(px[i] - rgb[0]) + Math.abs(px[i + 1] - rgb[1]) + Math.abs(px[i + 2] - rgb[2]) < 40) n++; } return n / s; }`;

async function abre(browser, url, errores, { W = 395, H = 821, piel = PIELES[0], nombre = '' } = {}) {
  const context = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, serviceWorkers: 'block', acceptDownloads: true });
  // (se cuenta lo que baja la página: con CONFETI la interfaz misma usa Archivo, así que aquí se fija CLÁSICO)
  await context.addInitScript(() => { try { localStorage.setItem('flip.estilo', 'clasico'); } catch (_) {} });
  await context.addInitScript(([p, t]) => { try { if (!sessionStorage.getItem('prueba.piel')) { localStorage.setItem('flip.piel', p); localStorage.setItem('flip.rollo.carcasa', t === 'oscuro' ? 'oscuro' : 'principal'); sessionStorage.setItem('prueba.piel', '1'); } } catch (_) {} }, piel);
  const page = await context.newPage();
  page.on('pageerror', e => errores.push((nombre || W) + ': ' + String(e.message || e).slice(0, 240)));
  const pedidos = []; page.on('request', r => pedidos.push(r.url()));
  const cdp = await context.newCDPSession(page);
  const ev = (f, a) => page.evaluate(f, a);
  const espera = ms => page.waitForTimeout(ms);
  const listo = () => page.waitForFunction(() => !document.body.dataset.cargando && typeof Texturas !== 'undefined' && Texturas.leidas(), null, { timeout: 20000 });
  let K = null;
  const cuenta = n => { K = { n, t: 0, d: 0, camino: [] }; };
  const cierra = () => { const r = { total: K.t + K.d, camino: K.camino.join(' → ') }; TOQUES[K.n] = TOQUES[K.n] || {}; TOQUES[K.n][W] = r; K = null; return r; };
  const toca = async (sel, nombreT, ms = 450) => {
    const l = page.locator(sel).filter({ visible: true }).first();
    await l.waitFor({ timeout: 8000 });
    const dentro = await l.evaluate(n => { const b = n.getBoundingClientRect(), c = n.closest('.cuerpo-hoja, .bj-cuerpo'); if (!c) return true; const q = c.getBoundingClientRect(); return b.top >= q.top - 1 && b.bottom <= q.bottom + 1; });
    if (!dentro) { await l.scrollIntoViewIfNeeded(); if (K) { K.d++; K.camino.push('⇅'); } await espera(250); }
    const b = await l.boundingBox();
    if (K) { K.t++; K.camino.push(nombreT || sel); }
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await espera(ms);
  };
  const dedo = async (pts, pasos = 6) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1], id: 1 }] });
    for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i]; for (let s = 1; s <= pasos; s++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: ax + (bx - ax) * s / pasos, y: ay + (by - ay) * s / pasos, id: 1 }] }); await espera(16); } }
    await espera(80); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await espera(300);
  };
  const pintadas = () => page.waitForFunction(() => Fichas.pendientes() === 0 || [...document.querySelectorAll('.ficha canvas')].every(c => c.__sello === c.__quiere || !c.getClientRects().length), null, { timeout: 12000 }).catch(() => {});
  const mide = async estado => {
    const t = await ev(TECLAS), l = await ev(LATERAL), tam = W + '×' + H + (nombre ? ' ' + nombre : '');
    assert.deepEqual(t.chicas, [], tam + ' · ' + estado + ': toda tecla ≥ 44 × 44: ' + JSON.stringify(t.chicas));
    assert.deepEqual(t.encima, [], tam + ' · ' + estado + ': ningún par encimado: ' + JSON.stringify(t.encima));
    assert.deepEqual(l, [], tam + ' · ' + estado + ': ninguna lista se corre de lado: ' + JSON.stringify(l));
    return t.n;
  };
  await page.goto(url); await listo();
  return { context, page, ev, espera, listo, toca, dedo, cuenta, cierra, pintadas, mide, pedidos, cdp };
}

// ── a + b · TEXTURAS ─────────────────────────────────────────────────────────────────────────────────────────────────
async function texturas(browser, url, origen, errores) {
  const P = await abre(browser, url, errores, { nombre: 'texturas' });
  const { page, ev, toca, listo, espera, cuenta, cierra, pintadas } = P;
  // sin texturas: la base del ESCÁNER no se crea, FONDO no trae TEXTURA y el PINCEL sigue como siempre
  await espera(500);
  const antes = await ev(async () => ({ base: (await indexedDB.databases()).some(b => b.name === 'flip-texturas'), lista: Texturas.lista().length }));
  assert.deepEqual(antes, { base: false, lista: 0 }, 'sin texturas la página no crea la base del ESCÁNER: ' + JSON.stringify(antes));
  await toca('#enBlanco', 'NUEVO', 700);
  await toca('#rail [data-k=fondo]', 'FONDO');
  assert.ok(await ev(() => !document.querySelector('#rail [data-k=tab-textura]')), 'sin texturas, FONDO no trae TEXTURA (la fila no estorba)');
  await toca('#soltarModo', '✓');
  await toca('#rail [data-k=pincel]', 'PINCEL', 600);
  assert.deepEqual(await ev(() => [...document.querySelectorAll('#rail .pestanas button')].map(b => b.dataset.k)), ['tab-punta', 'tab-grosor', 'tab-color', 'tab-relleno', 'listo'], 'sin texturas el PINCEL no cambia');
  await toca('#rail [data-k=listo]', '✓');
  const ids = await siembra(page, origen);
  await page.reload(); await listo();
  assert.deepEqual(await ev(() => Texturas.lista().map(t => [t.id, t.nombre, t.continua])), [[ids.hoja, 'HOJA', false], [ids.tela, 'TELA', true]], 'la página lee las texturas del ESCÁNER');
  await page.waitForFunction(() => state.view === 'editor', null, { timeout: 8000 });
  // a · FONDO › TEXTURA › la repetida: mosaico
  if (await ev(() => !!selected)) await toca('#soltarCapa', '✓');
  cuenta('textura de fondo (repetida)');
  await toca('#rail [data-k=fondo]', 'FONDO');
  await toca('#rail [data-k=tab-textura]', 'TEXTURA', 600);
  await pintadas();
  const fichas = await ev(() => { const c = [...document.querySelectorAll('#rail .viva.fichas .ficha canvas')].map(k => k.getContext('2d').getImageData(0, 0, k.width, k.height).data); let d = 0; for (let i = 0; i < c[0].length; i += 4) if (Math.abs(c[0][i] - c[1][i]) + Math.abs(c[0][i + 2] - c[1][i + 2]) > 60) d++; return { n: c.length, distintos: d }; });
  assert.ok(fichas.n === 2 && fichas.distintos > 500, 'FONDO › TEXTURA: una ficha dibujada por textura, distintas: ' + JSON.stringify(fichas));
  await toca('#rail [data-k="op-t' + ids.tela + '"]', 'TELA', 900);
  await page.waitForFunction(id => state.doc.fondo?.mosaico && state.doc.fondo.textura?.id === id && !!Dibujo.imagen(state.doc.fondo.fotoId), ids.tela, { timeout: 8000 });
  cierra();
  await espera(300);
  const mosaico = await ev(([F, T]) => { const f = (0, eval)(F); return { claro: f(T.claro), oscuro: f(T.oscuro), pasos: previous.length }; }, [CUANTO, TINTAS]);
  assert.ok(mosaico.claro > .3 && mosaico.oscuro > .3, 'la repetida llena el cuadro en mosaico (sus dos tintas por toda la pieza): ' + JSON.stringify(mosaico));
  // ESCALA: la tesela cambia de tamaño (otro dibujo); DESHACER la regresa
  const h0 = await ev(F => (0, eval)(F)(), HUELLA), e0 = await ev(() => state.doc.fondo.escala);
  await toca('#rail [data-k=escala]', 'ESCALA');
  const sl = await page.locator('#rail .deslizador2').boundingBox();
  await page.touchscreen.tap(sl.x + sl.width * .92, sl.y + sl.height / 2); await espera(400);
  const e1 = await ev(() => state.doc.fondo.escala), h1 = await ev(F => (0, eval)(F)(), HUELLA);
  assert.ok(e1 > e0 && h1 !== h0, 'ESCALA agranda la tesela del mosaico: ' + JSON.stringify({ e0, e1 }));
  await toca('#rail [data-k=volver]', '‹');
  // a · la página: como foto (el cuadro azul al centro de la pieza)
  cuenta('textura de fondo (página)');
  await toca('#rail [data-k="op-t' + ids.hoja + '"]', 'HOJA', 900);
  await page.waitForFunction(id => !state.doc.fondo?.mosaico && state.doc.fondo?.textura?.id === id && !!Dibujo.imagen(state.doc.fondo.fotoId), ids.hoja, { timeout: 8000 });
  cierra();
  await espera(300);
  const centro = () => ev(() => { const c = document.getElementById('art'); return [...c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data].slice(0, 3); });
  const cerca = (px, rgb) => Math.abs(px[0] - rgb[0]) + Math.abs(px[1] - rgb[1]) + Math.abs(px[2] - rgb[2]) < 40;
  let px = await centro();
  assert.ok(cerca(px, TINTAS.azul), 'la página entra como foto (su centro al centro de la pieza): ' + px);
  await toca('#soltarModo', '✓');
  // b · como CAPA: la fila TEXTURAS de la hoja de FOTO
  const capas0 = await ev(() => state.doc.objects.length), hc = await ev(F => (0, eval)(F)(), HUELLA);
  cuenta('textura como capa');
  await toca('#rail [data-k=foto]', 'FOTO', 900);
  await page.waitForFunction(() => [...document.querySelectorAll('.bj-hoja h3')].some(h => h.textContent === 'TEXTURAS') && !!document.querySelector('.bj-hoja [aria-label=TELA]'), null, { timeout: 6000 });
  await toca('.bj-hoja [aria-label=TELA]', 'TELA', 1200);
  await page.waitForFunction(n => state.doc.objects.length === n + 1 && object()?.tipo === 'recorte' && !!object().fotoId, capas0, { timeout: 8000 });
  cierra();
  assert.notEqual(await ev(F => (0, eval)(F)(), HUELLA), hc, 'la textura entra como capa recortable y se ve');
  await toca('#soltarCapa', '✓');
  // b · como PINCEL: la punta TEXTURA (en PUNTA › TODAS: 9) y PINCEL › TEXTURA; un trazo, un paso de deshacer
  cuenta('pincel de textura');
  await toca('#rail [data-k=pincel]', 'PINCEL', 700);
  await toca('#rail [data-k=tab-textura]', 'TEXTURA', 600);
  await toca('#rail [data-k="op-t' + ids.tela + '"]', 'TELA', 900);
  await page.waitForFunction(() => Lienzo.tipo('trazo').sesion()?.punta === 'textura', null, { timeout: 6000 });
  cierra();
  await ev(() => { const s = Lienzo.tipo('trazo').sesion(); s.grosor = 60; });
  const r = await ev(() => { const a = art.getBoundingClientRect(); return [a.left, a.top, a.width, a.height]; });
  const pasos0 = await ev(() => previous.length), oscuro0 = await ev(([F, T]) => (0, eval)(F)(T.oscuro), [CUANTO, TINTAS]);
  await P.dedo([[r[0] + r[2] * .1, r[1] + r[3] * .15], [r[0] + r[2] * .9, r[1] + r[3] * .2], [r[0] + r[2] * .1, r[1] + r[3] * .25], [r[0] + r[2] * .9, r[1] + r[3] * .3]], 10);
  await espera(400);
  const trazo = await ev(([F, T]) => { const t = state.doc.objects.find(o => o.tipo === 'trazo'); return { trazos: t?.trazos.map(x => ({ punta: x.punta, foto: !!x.fotoId })), pasos: previous.length, oscuro: (0, eval)(F)(T.oscuro) }; }, [CUANTO, TINTAS]);
  assert.ok(trazo.trazos?.length === 1 && trazo.trazos[0].punta === 'textura' && trazo.trazos[0].foto && trazo.pasos === pasos0 + 1 && trazo.oscuro > oscuro0 + .01, 'la punta TEXTURA pinta con la textura (guarda su foto), un paso de deshacer: ' + JSON.stringify({ ...trazo, pasos0, oscuro0 }));
  await toca('#rail [data-k=tab-punta]', 'PUNTA');
  await toca('#rail [data-k=todas]', 'TODAS', 600);
  assert.equal(await ev(() => document.querySelectorAll('#mobileTools .rejilla:not(.recientes) .ficha').length), 9, 'con texturas, PUNTA trae la TEXTURA: 9 puntas');
  await toca('#mobileTools [data-k=cerrar]', '✓');
  await toca('#rail [data-k=listo]', '✓ LISTO');
  await toca('#undo', '↶', 500);
  assert.ok(await ev(() => !state.doc.objects.some(o => o.tipo === 'trazo' && o.trazos.length)), 'DESHACER quita el trazo de textura de un paso');
  // a · por contrato: {que:'textura', id} → proyecto nuevo con esa textura de fondo, sin paso de deshacer
  await ev(id => sessionStorage.setItem('flip.estudio2.entra', JSON.stringify({ que: 'textura', id })), ids.hoja);
  await page.reload(); await listo();
  await page.waitForFunction(id => state.view === 'editor' && state.doc.fondo?.textura?.id === id && !!Dibujo.imagen(state.doc.fondo.fotoId), ids.hoja, { timeout: 10000 });
  await espera(400);
  const porContrato = await ev(() => ({ formato: state.doc.format, nombre: document.getElementById('docTitle').textContent, pasos: previous.length, llave: sessionStorage.getItem('flip.estudio2.entra'), id: state.id, foto: state.doc.fondo.fotoId }));
  px = await centro();
  assert.ok(porContrato.formato === 0 && porContrato.nombre === 'HOJA' && porContrato.pasos === 0 && porContrato.llave === null && cerca(px, TINTAS.azul), 'por contrato: la página de fondo, formato 4:5 (el más cercano a 3:4), con su nombre, sin paso de deshacer, llave consumida: ' + JSON.stringify({ ...porContrato, px }));
  await ev(id => sessionStorage.setItem('flip.estudio2.entra', JSON.stringify({ que: 'textura', id })), ids.tela);
  await page.reload(); await listo();
  await page.waitForFunction(id => state.view === 'editor' && state.doc.fondo?.mosaico && state.doc.fondo.textura?.id === id, ids.tela, { timeout: 10000 });
  const idTela = await ev(() => state.id);
  // sobrevive a recargar (último proyecto) y a que el ESCÁNER borre las texturas
  await page.reload(); await listo();
  await page.waitForFunction(id => state.view === 'editor' && state.id === id && !!Dibujo.imagen(state.doc.fondo.fotoId), idTela, { timeout: 10000 });
  await page.addScriptTag({ url: origen + '/docs/texturas.js' });
  await ev(async ([a, b]) => { await flipTexturas.remove(a); await flipTexturas.remove(b); }, [ids.tela, ids.hoja]);
  await ev(id => sessionStorage.setItem('flip.estudio2.entra', JSON.stringify({ que: 'proyecto', id })), porContrato.id);
  await page.reload(); await listo();
  await page.waitForFunction(id => state.view === 'editor' && state.id === id && !!Dibujo.imagen(state.doc.fondo.fotoId), porContrato.id, { timeout: 10000 });
  await espera(500);
  px = await centro();
  const tras = await ev(async f => ({ texturas: Texturas.lista().length, foto: !!(await flipProyectos.foto(f)), tab: null }), porContrato.foto);
  await toca('#rail [data-k=fondo]', 'FONDO');
  tras.tab = await ev(() => !!document.querySelector('#rail [data-k=tab-textura]'));
  assert.ok(cerca(px, TINTAS.azul) && tras.texturas === 0 && tras.foto && !tras.tab, 'borradas del ESCÁNER, la pieza se dibuja igual (su copia sigue en el proyecto) y FONDO ya no trae TEXTURA: ' + JSON.stringify({ ...tras, px }));
  step('a · texturas de fondo (mosaico con ESCALA, página como foto), por la interfaz y por contrato; sobreviven a recargar y a borrarse del ESCÁNER; la base no se crea', { mosaico, porContrato: { formato: porContrato.formato, nombre: porContrato.nombre } });
  step('b · textura como capa (FOTO › TEXTURAS) y como punta de pincel (un paso de deshacer)', { trazo });
  await P.context.close();
}

// ── c · LAS CINCO LETRAS DE CAPAS ─────────────────────────────────────────────────────────────────────────────────────
async function letras(browser, url, errores) {
  const P = await abre(browser, url, errores, { nombre: 'letras' });
  const { page, ev, toca, espera, cuenta, cierra, pintadas, pedidos } = P;
  const IDS = ['PIXEL', 'VIDEO', 'SERIF', 'LECTURA', 'BOOM'], deCapas = /\/letras\.js|letras\.css|fredoka|archivo\.woff2|fraunces\.woff2/;
  await toca('#enBlanco', 'NUEVO', 700);
  await ev(() => { Riel.agrega(Object.assign(Lienzo.crea('texto', { texto: 'Hola Ñandú' }, state.doc), { y: .4 })); });
  await espera(400); await pintadas();
  const alAbrir = await ev(I => ({ familias: flipTipos.familias().filter(f => I.includes(f.id)).map(f => [f.id, f.lista]), letra: [...document.querySelectorAll('#rail .viva.fichas .ficha')].map(b => b.dataset.k) }), IDS);
  assert.deepEqual(alAbrir.familias, IDS.map(id => [id, false]), 'las cinco letras de CAPAS están en flipTipos, diferidas: ' + JSON.stringify(alAbrir));
  assert.deepEqual(pedidos.filter(u => deCapas.test(u)), [], 'al abrir la página y LETRA no se pide ninguna letra de CAPAS');
  const h0 = await ev(F => (0, eval)(F)(), HUELLA);
  cuenta('letra de CAPAS (BOOM)');
  await toca('#rail [data-k=todas]', '▦ TODAS', 900);
  const vistas = new Set();
  const mira = () => ev(I => [...document.querySelectorAll('#mobileTools .ficha[data-k^="op-"]')].filter(b => { const r = b.getBoundingClientRect(), c = b.closest('.cuerpo-hoja').getBoundingClientRect(); return b.getClientRects().length && r.bottom > c.top && r.top < c.bottom; }).map(b => b.dataset.k.slice(3)).filter(id => I.includes(id)), IDS);
  for (const id of await mira()) vistas.add(id);
  await toca('#mobileTools .rejilla:not(.recientes) [data-k="op-BOOM"]', 'BOOM', 900);
  cierra();
  for (const id of await mira()) vistas.add(id);
  await page.waitForFunction(I => I.every(id => { const c = document.querySelector('#mobileTools .rejilla:not(.recientes) [data-k="op-' + id + '"] canvas'); return c && c.__sello === c.__quiere && flipTipos.__capas.lista(id); }), IDS, { timeout: 15000 });
  for (const id of await mira()) vistas.add(id);
  const pedidas = await ev(I => I.filter(id => flipTipos.__capas.lista(id)), IDS);
  assert.ok(pedidas.every(id => vistas.has(id)) && pedidos.some(u => /\/letras\.js/.test(u)), 'cada letra de CAPAS se pide cuando su ficha se ve: ' + JSON.stringify({ pedidas, vistas: [...vistas] }));
  // fichas dibujadas en su letra: distintas entre sí, de dos en dos
  const fichas = await ev(I => {
    const px = I.map(id => { const c = document.querySelector('#mobileTools .rejilla:not(.recientes) [data-k="op-' + id + '"] canvas'); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; });
    let min = Infinity; for (let a = 0; a < px.length; a++) for (let b = a + 1; b < px.length; b++) { let d = 0; for (let i = 0; i < px[a].length; i += 4) if (Math.abs(px[a][i] - px[b][i]) + Math.abs(px[a][i + 1] - px[b][i + 1]) + Math.abs(px[a][i + 2] - px[b][i + 2]) > 60) d++; min = Math.min(min, d); }
    return { min };
  }, IDS);
  assert.ok(fichas.min > 150, 'las cinco fichas, cada una en su letra y distintas entre sí: ' + JSON.stringify(fichas));
  await page.waitForFunction(() => object()?.letra === 'BOOM', null, { timeout: 6000 });
  await espera(300);
  assert.notEqual(await ev(F => (0, eval)(F)(), HUELLA), h0, 'el texto cambia a BOOM');
  // el parecido contra CAPAS: el mismo renglón con flipLetras (lo que pintaba CAPAS, en bloque) y con la capa de texto de
  // ESTUDIO, al mismo cuerpo; cada uno a su caja de tinta, en blanco y negro, y medido (IoU de la tinta) contra el piso:
  // CAPAS contra CAPAS corrido 0,37 px (lo que cambia solo el antialias).
  const parecido = await ev(I => {
    const W = 1800, H = 420, fs = 160, texto = 'BOOM Ñandú 2026', out = {}, en = Lienzo.entorno(state.doc, W, H), def = Lienzo.tipo('texto');
    const lienzo = pinta => { const c = document.createElement('canvas'); c.width = W; c.height = H; c.__capa = 'prueba:parecido'; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); pinta(g); return c; };
    const caja = c => { const d = c.getContext('2d').getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = 0, y1 = 0; for (let i = 0; i < W * H; i++) if (d[i * 4] < 128) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return [x0, y0, x1 - x0 + 1, y1 - y0 + 1]; };
    for (const id of I) {
      const f = id.toLowerCase(), a = lienzo(g => flipLetras.pintar(g, { t: texto, f, c: '#000000' }, fs, W / 2, H / 2, 0)), z = lienzo(g => flipLetras.pintar(g, { t: texto, f, c: '#000000' }, fs, W / 2 + .37, H / 2 + .41, 0));
      const b = lienzo(g => { g.translate(W / 2, H / 2); g.scale(fs / 100, fs / 100); def.dibuja(g, { tipo: 'texto', id: 'parecido', texto, letra: id, color: '#000000', alinea: 'centro' }, 0, en); });
      const A = caja(a), w = A[2], h = A[3];
      const lleva = (c, k) => { const q = document.createElement('canvas'); q.width = w; q.height = h; const g = q.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(c, k[0], k[1], k[2], k[3], 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
      // (estricto: IoU de la tinta; a 1 px: qué parte de la tinta de cada uno cae a un punto o menos de la del otro)
      const mide = c => {
        const pa = lleva(a, A), pb = lleva(c, caja(c)), ta = new Uint8Array(w * h), tb = new Uint8Array(w * h);
        let i = 0, u = 0; for (let j = 0; j < w * h; j++) { ta[j] = pa[j * 4] < 128; tb[j] = pb[j * 4] < 128; if (ta[j] && tb[j]) i++; if (ta[j] || tb[j]) u++; }
        const cerca = (m, x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h && m[Y * w + X]) return true; } return false; };
        let na = 0, ca = 0, nb = 0, cb = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = y * w + x; if (ta[j]) { na++; if (cerca(tb, x, y)) ca++; } if (tb[j]) { nb++; if (cerca(ta, x, y)) cb++; } }
        return [+(i / u).toFixed(3), +Math.min(ca / na, cb / nb).toFixed(4)];
      };
      const B = caja(b), [iou, a1] = mide(b), [piso] = mide(z);
      out[id] = { iou, piso, a1px: a1, ancho: +(B[2] / A[2]).toFixed(3), alto: +(B[3] / A[3]).toFixed(3) };
      if (id === 'BOOM') { const otra = lienzo(g => flipLetras.pintar(g, { t: texto, f: 'lectura', c: '#000000' }, fs, W / 2, H / 2, 0)), [, x1] = mide(otra); out.control = { 'BOOM contra LECTURA de CAPAS a 1 px': x1 }; }
    }
    return out;
  }, IDS);
  for (const id of IDS) assert.ok(parecido[id].a1px >= .99 && parecido[id].iou >= parecido[id].piso - .03 && Math.abs(parecido[id].ancho - 1) < .025 && Math.abs(parecido[id].alto - 1) < .04, id + ': la capa de ESTUDIO se ve como el texto de CAPAS (≥ 99 % de la tinta a 1 px de la otra; IoU ≥ el piso − 0,03; ancho y alto a menos de 2,5 % y 4 %): ' + JSON.stringify(parecido[id]));
  assert.ok(parecido.control['BOOM contra LECTURA de CAPAS a 1 px'] < .9, 'la medida distingue letras: BOOM contra LECTURA no pasa: ' + JSON.stringify(parecido.control));
  step('c · las cinco letras de CAPAS: diferidas, se piden al verse, fichas distintas, el texto cambia; parecido contra CAPAS', { parecido, pedidas });
  await P.context.close();
  return parecido;
}

// ── d · CONTORNO, PLACA, SOMBRA, DOBLE ───────────────────────────────────────────────────────────────────────────────
async function bordes(browser, url, errores) {
  const P = await abre(browser, url, errores, { nombre: 'bordes' });
  const { page, ev, toca, espera, listo, cuenta, cierra, pintadas } = P;
  await toca('#enBlanco', 'NUEVO', 700);
  await ev(() => { Riel.agrega(Object.assign(Lienzo.crea('texto', { texto: 'HOLA' }, state.doc), { y: .45, escala: 1.6 })); });
  await espera(300);
  const huella = () => ev(F => (0, eval)(F)(), HUELLA);
  // una capa sin los campos nuevos se dibuja igual que con el tipo de siempre (lienzo.js), punto por punto; también en
  // las letras de CAPAS sin borde (la de VIDEO trae su sombra dura, como en CAPAS)
  const igual = await ev(F => {
    const f = (0, eval)(F), envuelto = Lienzo.tipo('texto'), base = BordesTexto.base, out = {};
    for (const letra of [0, 2, 'BOOM', 'SERIF']) {
      const d = structuredClone(state.doc); d.objects[0].letra = letra;
      const a = f(d); Lienzo.registra('texto', base); const b = f(d); Lienzo.registra('texto', envuelto); out[letra] = a === b;
    }
    return out;
  }, HUELLA);
  assert.deepEqual(igual, { 0: true, 2: true, BOOM: true, SERIF: true }, 'una capa sin campos nuevos se dibuja idéntica a como la dibuja el tipo de siempre: ' + JSON.stringify(igual));
  const liso = await huella();
  cuenta('contorno');
  await toca('#rail [data-k=tab-mas]', 'MÁS');
  await toca('#rail [data-k=tab-estilo]', 'ESTILO', 700);
  await pintadas();
  const fichas = await ev(() => { const b = [...document.querySelectorAll('#rail .viva.fichas .ficha')]; const px = b.map(x => { const c = x.querySelector('canvas'); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; }); let min = Infinity; for (let i = 0; i < px.length; i++) for (let j = i + 1; j < px.length; j++) { let d = 0; for (let k = 0; k < px[i].length; k += 4) if (Math.abs(px[i][k] - px[j][k]) + Math.abs(px[i][k + 1] - px[j][k + 1]) + Math.abs(px[i][k + 2] - px[j][k + 2]) > 50) d++; min = Math.min(min, d); } return { k: b.map(x => x.dataset.k), min, pulsada: b.filter(x => x.getAttribute('aria-pressed') === 'true').map(x => x.dataset.k) }; });
  assert.ok(fichas.k.join() === 'op-liso,op-contorno,op-placa,op-sombra,op-doble' && fichas.min > 40 && fichas.pulsada.join() === 'op-liso', 'ESTILO: LISO · CONTORNO · PLACA · SOMBRA · DOBLE, cada ficha con el texto de la capa y distinta: ' + JSON.stringify(fichas));
  const campos = { contorno: o => /^#[0-9a-f]{6}$/.test(o.contorno), placa: o => o.placa === true, sombra: o => o.sombra === true, doble: o => /^#[0-9a-f]{6}$/.test(o.doble) };
  const res = {};
  for (const k of Object.keys(campos)) {
    const p0 = await ev(() => previous.length);
    await toca('#rail [data-k=op-' + k + ']', k.toUpperCase(), 500);
    if (k === 'contorno') cierra();
    const puesto = await ev(() => { const o = object(); return { contorno: o.contorno, placa: o.placa, sombra: o.sombra, doble: o.doble, grosor: o.grosor, pasos: previous.length }; });
    const h1 = await huella();
    assert.ok(campos[k](puesto) && puesto.pasos === p0 + 1 && h1 !== liso, k + ': un toque lo pone (un paso de deshacer) y los píxeles cambian: ' + JSON.stringify(puesto));
    await toca('#rail [data-k=op-' + k + ']', k.toUpperCase() + ' otra vez', 500);
    const quitado = await ev(() => { const o = object(); return ['contorno', 'placa', 'sombra', 'doble', 'grosor'].filter(c => c in o); });
    assert.deepEqual(quitado, [], k + ': otro toque lo quita (sin dejar campos)');
    assert.equal(await huella(), liso, k + ': quitado, la capa se ve como antes, punto por punto');
    res[k] = h1;
  }
  assert.equal(new Set(Object.values(res)).size, 4, 'cada estilo se ve distinto');
  // LISO lo quita todo
  for (const k of ['contorno', 'sombra', 'placa']) await toca('#rail [data-k=op-' + k + ']', k, 400);
  await toca('#rail [data-k=op-liso]', 'LISO', 500);
  assert.equal(await huella(), liso, 'LISO quita todo de un toque');
  // BORDE (su color, en la fila de COLOR) y GROSOR: con contorno puesto, en MÁS
  await toca('#rail [data-k=op-contorno]', 'CONTORNO', 400);
  const conBorde = await huella();
  await toca('#rail [data-k=volver]', '‹');
  cuenta('color del contorno');
  await toca('#rail [data-k=tab-borde-color]', 'BORDE');
  const tinta = await ev(() => Dibujo.paletteOf(state.doc)[4]);
  await toca('#rail [data-k=tinta-3]', 'tinta 4');
  cierra();
  assert.ok(await ev(t => object().contorno === t, tinta) && await huella() !== conBorde, 'MÁS › BORDE pone el color del contorno');
  await mide2(P, 'MÁS › BORDE');
  await toca('#rail [data-k=volver]', '‹');
  await toca('#rail [data-k=tab-borde-grosor]', 'GROSOR');
  const sl = await page.locator('#rail .deslizador2').boundingBox();
  await page.touchscreen.tap(sl.x + sl.width * .9, sl.y + sl.height / 2); await espera(300);
  assert.ok(await ev(() => object().grosor > .15), 'MÁS › GROSOR engruesa el contorno');
  await toca('#rail [data-k=volver]', '‹');
  // deCapas: no se dibuja, viaja al duplicar, guardar y reabrir
  const DE = { linea: true, calca: true, ancho: 1.3, alto: .9, inclina: .2, ls: .05, lh: 1.2, may: true, camino: [[0, 0], [10, 5]], relleno: 'degradado', tex: 3, ejes: { wght: 700 }, semilla: 7 };
  await ev(() => { const o = object(); for (const k of ['contorno', 'grosor']) delete o[k]; editorDirty = true; });
  const sinDe = await huella();
  await ev(de => { checkpoint(); object().deCapas = structuredClone(de); editorDirty = true; saved(); }, DE);
  assert.equal(await huella(), sinDe, 'deCapas no se dibuja');
  await toca('#duplicarCapa', 'DUPLICAR', 500);
  const dos = await ev(() => state.doc.objects.filter(o => o.tipo === 'texto').map(o => o.deCapas));
  assert.ok(dos.length === 2 && dos.every(d => JSON.stringify(d) === JSON.stringify(dos[0])), 'deCapas viaja al duplicar');
  const id = await ev(async () => { sucio = true; await persiste(); return state.id; });
  await page.reload(); await listo();
  await page.waitForFunction(i => state.view === 'editor' && state.id === i, id, { timeout: 10000 });
  const reabierto = await ev(() => state.doc.objects.filter(o => o.tipo === 'texto').map(o => o.deCapas));
  assert.ok(reabierto.length === 2 && reabierto.every(d => JSON.stringify(d) === JSON.stringify(DE)), 'deCapas intacto al guardar y reabrir: ' + JSON.stringify(reabierto));
  step('d · CONTORNO, PLACA, SOMBRA y DOBLE (un toque pone, otro quita, un paso cada uno), LISO, BORDE y GROSOR; capa sin campos idéntica; deCapas intacto', { fichas: fichas.min });
  await P.context.close();
}
async function mide2(P, estado) { await P.pintadas(); return P.mide(estado); }

// ── e · LA SALIDA GRANDE ─────────────────────────────────────────────────────────────────────────────────────────────
async function salida(browser, url, errores) {
  const P = await abre(browser, url, errores, { nombre: 'salida' });
  const { page, ev, toca, espera, listo, cuenta, cierra } = P;
  const foto = (w, h) => ev(async ([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), d = g.createLinearGradient(0, 0, w, h); d.addColorStop(0, '#2b5f8a'); d.addColorStop(1, '#e2a248'); g.fillStyle = d; g.fillRect(0, 0, w, h); const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .85)); c.width = 0; return flipProyectos.guardaFoto(b); }, [w, h]);
  const abreFoto = async id => { await ev(i => sessionStorage.setItem('flip.estudio2.entra', JSON.stringify({ que: 'foto', fotoId: i })), id); await page.reload(); await listo(); await page.waitForFunction(i => state.view === 'editor' && state.doc.fondo?.fotoId === i && !!Dibujo.imagen(i), id, { timeout: 15000 }); await espera(300); };
  const saca = async () => {
    const n0 = await ev(async () => (await Carrete.all()).length);
    await ev(() => { window.__avisos = []; new MutationObserver(() => window.__avisos.push(document.getElementById('aviso').textContent)).observe(document.getElementById('aviso'), { childList: true, subtree: true, characterData: true }); });
    await toca('#out', 'SACAR', 300);
    await page.waitForFunction(() => /EN EL CARRETE/.test(document.getElementById('aviso').textContent) && !document.getElementById('aviso').hidden, null, { timeout: 90000 });
    return ev(async n => { const l = await Carrete.all(); const g = l[0], out = []; for (const f of g.files) { let w = 0, h = 0; if (f.blob.type.startsWith('image/')) { const b = await createImageBitmap(f.blob); w = b.width; h = b.height; b.close(); } out.push({ name: f.name, type: f.blob.type, w, h }); } return { juegos: l.length - n, files: out, avisos: window.__avisos.join(' | ') }; }, n0);
  };
  // sin foto grande: no hay TAMAÑO (a quien no lo usa no le cuesta nada)
  await toca('#enBlanco', 'NUEVO', 700);
  await toca('#rail [data-k=pieza]', 'PIEZA', 500);
  assert.ok(await ev(() => !document.querySelector('#rail [data-k=tab-tamano]')), 'sin foto de fondo grande, PIEZA no trae TAMAÑO');
  // foto de 3000 × 2000: una de fuera abre en su proporción (3:2, v176). El resto se mira en la 16:9: de fábrica sale la de siempre
  // (1920); MÁXIMO, a la medida de la foto
  await abreFoto(await foto(3000, 2000));
  assert.equal(await ev(() => state.doc.format), 5, 'la foto 3:2 abre una pieza 3:2, sin recorte');
  await ev(() => { state.doc.format = 3; delete state.doc.salida; resizeArt(); saved(); drawRail(); });
  const fabrica = await saca();
  const png = fabrica.files.find(f => /\.png$/.test(f.name));
  assert.ok(png && png.w === 1920 && png.h === 1080 && !fabrica.files.some(f => /\.jpg$/.test(f.name)), 'de fábrica la imagen sale a la medida de siempre (1920 la 16:9): ' + JSON.stringify(fabrica.files));
  cuenta('salida máxima');
  await toca('#rail [data-k=pieza]', 'PIEZA', 500);
  await toca('#rail [data-k=tab-tamano]', 'TAMAÑO', 500);
  await P.pintadas();
  const tam = await ev(() => [...document.querySelectorAll('#rail .viva.fichas .ficha')].map(b => ({ k: b.dataset.k, d: b.getAttribute('aria-label'), p: b.getAttribute('aria-pressed'), tinta: (() => { const c = b.querySelector('canvas'), px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const s = new Set(); for (let i = 0; i < px.length; i += 16) s.add(px[i] >> 4); return s.size; })() })));
  assert.ok(tam.length === 2 && tam[0].p === 'true' && tam.every(f => f.tinta > 2) && /3000 × 1688/.test(tam[1].d), 'TAMAÑO: dos fichas dibujadas (la de siempre puesta; MÁXIMO 3000 × 1688): ' + JSON.stringify(tam));
  await P.mide('PIEZA › TAMAÑO');
  await toca('#rail [data-k=op-max]', 'MÁXIMO', 500);
  cierra();
  await toca('#soltarModo', '✓');
  assert.equal(await ev(() => state.doc.salida), 'max', 'MÁXIMO queda en el proyecto');
  const max = await saca();
  const jpg = max.files.find(f => /\.jpg$/.test(f.name));
  assert.ok(jpg && jpg.w === 3000 && jpg.h === 1688 && !max.files.some(f => /\.png$/.test(f.name)), 'MÁXIMO: la imagen a la medida de la foto, 3000 de lado mayor: ' + JSON.stringify(max.files));
  // recordado: al recargar sigue en MÁXIMO
  const idp = await ev(async () => { sucio = true; await persiste(); return state.id; });
  await page.reload(); await listo();
  await page.waitForFunction(i => state.view === 'editor' && state.id === i, idp, { timeout: 10000 });
  assert.equal(await ev(() => state.doc.salida), 'max', 'TAMAÑO se recuerda en el proyecto');
  // tope: una foto de 6000 × 3400 (16:9) sale a 4096
  await abreFoto(await foto(6000, 3400));
  await ev(() => { state.doc.salida = 'max'; });
  const tope = await saca();
  const t4 = tope.files.find(f => /\.jpg$/.test(f.name));
  assert.ok(t4 && Math.max(t4.w, t4.h) === 4096 && t4.w === 4096 && t4.h === 2304, 'con una foto más grande, el tope: 4096 de lado mayor: ' + JSON.stringify(tope.files));
  // si el lienzo grande falla (iPhone), sale la de siempre con aviso
  await ev(() => { const o = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (cb, tipo, q) { if (tipo === 'image/jpeg' && this.__capa === 'salida:grande') { setTimeout(() => cb(null), 10); return; } return o.call(this, cb, tipo, q); }; });
  const falla = await saca();
  const f19 = falla.files.find(f => /\.png$/.test(f.name));
  assert.ok(f19 && f19.w === 1920 && !falla.files.some(f => /\.jpg$/.test(f.name)) && /NO SE PUDO A 4096 · SALE A 1920/.test(falla.avisos), 'si el lienzo grande falla, sale a la medida de siempre y lo avisa: ' + JSON.stringify(falla));
  step('e · SACAR › MÁXIMO a la medida de la foto (3000), tope 4096, de fábrica la de siempre, recordado; si falla, la de siempre con aviso', { fabrica: png, max: jpg, tope: t4 });
  await P.context.close();
}

// ── f · LAS CUATRO PIELES × 395 Y 360 ─────────────────────────────────────────────────────────────────────────────────
const FOTO_GRANDE = async () => { const c = document.createElement('canvas'); c.width = 3000; c.height = 3750; const g = c.getContext('2d'); g.fillStyle = '#556b2f'; g.fillRect(0, 0, 3000, 3750); const id = await flipProyectos.guardaFoto(await new Promise(ok => c.toBlob(ok, 'image/jpeg', .8))); c.width = 0; await flipProyectos.imagen(id); checkpoint(); state.doc.fondo = { tipo: 'imagen', fotoId: id, x: .5, y: .5, escala: 1 }; editorDirty = true; saved(); drawRail(); };
async function pieles(browser, url, origen, errores) {
  const resumen = {};
  for (const piel of PIELES) {
    const P = await abre(browser, url, errores, { piel, nombre: piel.join(' ') });
    const { page, ev, toca, espera, listo, pintadas } = P;
    await siembra(page, origen);
    await page.reload(); await listo();
    for (const [W, H] of [[395, 821], [360, 640]]) {
      await page.setViewportSize({ width: W, height: H }); await espera(300);
      const tag = W + '×' + H + ' ' + piel.join(' ');
      const mide = async e => {
        await pintadas(); await espera(150);
        const t = await ev(TECLAS), l = await ev(LATERAL);
        assert.deepEqual(t.chicas, [], tag + ' · ' + e + ': toda tecla ≥ 44 × 44: ' + JSON.stringify(t.chicas));
        assert.deepEqual(t.encima, [], tag + ' · ' + e + ': nada encimado: ' + JSON.stringify(t.encima));
        assert.deepEqual(l, [], tag + ' · ' + e + ': sin desplazamiento lateral: ' + JSON.stringify(l));
        resumen[tag] = (resumen[tag] || 0) + 1;
      };
      if (await ev(() => state.view !== 'home')) await ev(() => sale('home'));
      await toca('#enBlanco', 'NUEVO', 700);
      const tela = await ev(() => Texturas.lista().find(t => t.continua).id);
      await toca('#rail [data-k=fondo]', 'FONDO'); await toca('#rail [data-k=tab-textura]', 'TEXTURA', 600); await mide('FONDO › TEXTURA');
      await toca('#rail [data-k="op-t' + tela + '"]', 'TELA', 800); await mide('FONDO › TEXTURA con mosaico (ESCALA)');
      await toca('#rail [data-k=escala]', 'ESCALA'); await mide('FONDO › ESCALA');
      await toca('#rail [data-k=volver]', '‹');
      await ev(FOTO_GRANDE); await espera(300);
      await toca('#soltarModo', '✓');
      await toca('#rail [data-k=pieza]', 'PIEZA', 500); await toca('#rail [data-k=tab-tamano]', 'TAMAÑO', 500); await mide('PIEZA › TAMAÑO');
      await toca('#soltarModo', '✓');
      await toca('#rail [data-k=foto]', 'FOTO', 900);
      await page.waitForFunction(() => !!document.querySelector('.bj-hoja [aria-label=TELA]'), null, { timeout: 6000 });
      await page.locator('.bj-hoja [aria-label=TELA]').scrollIntoViewIfNeeded(); await espera(300); await mide('FOTO › TEXTURAS');
      await toca('.bj-hoja [data-k=cerrar]', '✓', 500);
      await toca('#rail [data-k=pincel]', 'PINCEL', 700); await toca('#rail [data-k=tab-textura]', 'TEXTURA', 600); await mide('PINCEL › TEXTURA');
      await toca('#rail [data-k=tab-punta]', 'PUNTA', 500); await mide('PINCEL › PUNTA (con TEXTURA)');
      await toca('#rail [data-k=listo]', '✓');
      await ev(() => { Riel.agrega(Object.assign(Lienzo.crea('texto', { texto: 'PIEL' }, state.doc), { y: .4 })); });
      await espera(300);
      await toca('#rail [data-k=tab-mas]', 'MÁS'); await mide('texto › MÁS');
      await toca('#rail [data-k=tab-estilo]', 'ESTILO', 600); await mide('MÁS › ESTILO');
      await toca('#rail [data-k=op-contorno]', 'CONTORNO'); await toca('#rail [data-k=op-doble]', 'DOBLE'); await mide('MÁS › ESTILO con CONTORNO y DOBLE');
      await toca('#rail [data-k=volver]', '‹'); await mide('MÁS con BORDE y GROSOR');
      await toca('#rail [data-k=tab-borde-color]', 'BORDE'); await mide('MÁS › BORDE');
      await toca('#rail [data-k=volver]', '‹'); await toca('#rail [data-k=tab-borde-grosor]', 'GROSOR'); await mide('MÁS › GROSOR');
      await toca('#rail [data-k=volver]', '‹');
      await toca('#rail [data-k=tab-letra]', 'LETRA'); await toca('#rail [data-k=todas]', 'TODAS', 800);
      await page.locator('#mobileTools .rejilla:not(.recientes) [data-k="op-BOOM"]').scrollIntoViewIfNeeded(); await espera(600); await mide('LETRA › TODAS (las de CAPAS)');
      await toca('#mobileTools [data-k=cerrar]', '✓');
      await toca('#soltarCapa', '✓');
    }
    await P.context.close();
  }
  step('f · las cuatro pieles × 395 y 360: teclas ≥ 44, nada encimado, sin desplazamiento lateral en FONDO › TEXTURA y ESCALA, PIEZA › TAMAÑO, FOTO › TEXTURAS, PINCEL › TEXTURA y PUNTA, MÁS › ESTILO, BORDE y GROSOR, LETRA › TODAS', resumen);
}

(async () => {
  const srv = await sirveRaiz();
  const url = srv.url + '/docs/estudio2/';
  const browser = await launch();
  const errores = [];
  try {
    await texturas(browser, url, srv.url, errores);
    await letras(browser, url, errores);
    await bordes(browser, url, errores);
    await salida(browser, url, errores);
    await pieles(browser, url, srv.url, errores);
    assert.deepEqual(errores, [], 'sin errores de página: ' + errores.join(' | '));
    step('toques de cada cosa nueva', TOQUES);
    console.log('PASS · ESTUDIO único · pieza C');
  } finally {
    await browser.close();
    await srv.cierra();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
