'use strict';
// ESTUDIO único (docs/estudio2: banda.js, riel.js, fichas.js, apariencia.js): la página de ESTUDIO con «fila viva +
// hoja completa», con toques de verdad (CDP táctil a 395 × 821 y 360 × 640; ratón a 1280 × 800).
//   a · AÑADIR: seis teclas en una fila, sin desplazamiento
//   b · con una capa elegida: la cabecera (✓ · BORRAR · DUPLICAR · ADELANTE · ATRÁS · CAPAS · ↶ ↷) y ≤ 2 filas abajo
//   c · toda tecla ≥ 44 × 44 y ningún par encimado, en cada estado
//   d · ninguna lista de opciones con desplazamiento lateral
//   e · ninguna opción «a ciegas»: cada ficha lleva su dibujo; en LETRA, cada ficha en SU familia
//   f · lo que cuesta cada tarea (toques + deslizamientos), contra los topes de la campaña
//   g · la pieza: en reposo a todo el ancho (4:5); con una hoja abierta ≥ 47 % (395) / 43 % (360) del alto
//   h · la entrada por contrato (proyecto, foto, foto de video, estampilla)
//   i · la piel y el tema de la app en las cuatro combinaciones, con contraste ≥ 4.5:1 en teclas y rótulos
//   j · el cuadro más largo con la CPU ×4 al abrir LETRA y PEGATINA y al arrastrar una capa con la fila viva a la vista
//   y el nombre del proyecto a 360 px, SACAR de un toque (aviso ≥ 4 s que no tapa la pieza), JUEGO en ≤ 2 toques, la
//   computadora (rejilla dibujada en la columna, ⌘Z ⌘D Supr flechas) y los enganches (pestaña, fuente, salida, latido).
//   FLIP_URL no hace falta: levanta su propio servidor.   node tests/estudio-uno.cjs
const assert = require('node:assert/strict');
const { launch } = require('./lib/harness.cjs');
const { sirveRaiz } = require('./lib/raiz.cjs');

const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const PIELES = [['interfaz', 'claro'], ['interfaz', 'oscuro'], ['objeto', 'claro'], ['objeto', 'oscuro']];
// Topes de la campaña (toques + deslizamientos), 395 / 360.
const TOPES = {
  'letra 1.ª': [1, 1], 'letra 8.ª': [2, 2], 'letra última': [2, 2], 'color de paleta': [2, 2], 'color libre': [1, 1],
  'pegatina primera': [2, 2], 'pegatina última del último grupo': [4, 5], 'estampilla': [3, 4], 'borrar': [1, 1], 'al fondo': [2, 2],
  'fondo color': [2, 2], 'fondo foto': [2, 2], 'sacar y ver': [2, 2], 'reabrir': [2, 2], 'juego completo': [2, 2],
};

// ── LO QUE SE MIDE EN LA PÁGINA ─────────────────────────────────────────────────────────────────────────────────────
// (c) las teclas visibles: tamaño y encimados (pares que se pisan más de 1 px²)
function TECLAS() {
  const vis = n => { if (!n.getClientRects().length) return false; const s = getComputedStyle(n); if (s.visibility === 'hidden' || +s.opacity === 0) return false; const r = n.getBoundingClientRect(); return r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  // (lo que una lista con desplazamiento vertical deja fuera de su caja no se ve)
  const recorta = n => { let r = n.getBoundingClientRect(), l = r.left, t = r.top, d = r.right, b = r.bottom; for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowY + s.overflowX)) { const q = p.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); d = Math.min(d, q.right); b = Math.min(b, q.bottom); } } return { l, t, d, b, w: d - l, h: b - t, entero: d - l >= r.width - .5 && b - t >= r.height - .5 }; };
  const nodos = [...document.querySelectorAll('#editor button, #editor [role=slider], #home button, header a')].filter(vis);
  const cajas = nodos.map(n => ({ n, k: (n.dataset.k || n.id || n.getAttribute('aria-label') || n.className || '').slice(0, 40), r: n.getBoundingClientRect(), c: recorta(n) })).filter(x => x.c.w > 1 && x.c.h > 1);
  const chicas = cajas.filter(x => x.c.entero && (x.r.width < 43.5 || x.r.height < 43.5)).map(x => x.k + ' ' + Math.round(x.r.width) + '×' + Math.round(x.r.height));
  const encima = [];
  for (let i = 0; i < cajas.length; i++) for (let j = i + 1; j < cajas.length; j++) {
    const a = cajas[i], b = cajas[j]; if (a.n.contains(b.n) || b.n.contains(a.n)) continue;
    // (el espectro abierto y el pulgar del deslizador van encima a propósito mientras se arrastran: no están abiertos aquí)
    const w = Math.min(a.c.d, b.c.d) - Math.max(a.c.l, b.c.l), h = Math.min(a.c.b, b.c.b) - Math.max(a.c.t, b.c.t);
    if (w > 1 && h > 1) encima.push(a.k + ' × ' + b.k);
  }
  return { n: cajas.length, chicas, encima };
}
// (d) listas que se corren de lado (en la banda, las hojas y la cabecera)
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
// (b) las filas de mandos de la banda de abajo (bandas horizontales de teclas visibles dentro de #rail)
function FILAS() {
  const rail = document.getElementById('rail'); if (!rail.getClientRects().length) return { abajo: 0, cabecera: false };
  const ys = [...rail.querySelectorAll('button, [role=slider], .espectro')].filter(n => n.getClientRects().length && n.getBoundingClientRect().height > 1).map(n => { const r = n.getBoundingClientRect(); return [r.top, r.bottom]; }).sort((a, b) => a[0] - b[0]);
  const bandas = []; for (const [t, b] of ys) { const u = bandas[bandas.length - 1]; if (u && t < u[1] - 2) u[1] = Math.max(u[1], b); else bandas.push([t, b]); }
  return { abajo: bandas.length, cabecera: !!document.querySelector('.barra').getClientRects().length };
}
function PIEZA() { const a = document.getElementById('art').getBoundingClientRect(); return { w: Math.round(a.width), h: Math.round(a.height), pct: +(100 * a.height / innerHeight).toFixed(1) }; }
// (e) cómo se enseñan las opciones de las listas a la vista: con dibujo (lienzo o imagen), muestra de color o deslizador
function A_CIEGAS() {
  const out = [];
  for (const b of document.querySelectorAll('#rail .viva.fichas > button:not([data-k=todas]), .rejilla > button, .bj-fila > button, #deskPanel .rejilla > button')) {
    if (!b.getClientRects().length) continue;
    // (una opción es una ficha con su dibujo; lo demás de la fila son acciones con su icono: TODAS, ESCALA, FIJAR…)
    const dibujo = !!b.querySelector('canvas, img') || b.matches('.muestra2');
    if (b.matches('.ficha, .bj-mini, .rejilla > button') ? !dibujo : !b.querySelector('svg')) out.push(b.dataset.k || b.getAttribute('aria-label'));
  }
  for (const b of document.querySelectorAll('#rail .viva.color > button')) if (b.getClientRects().length && !b.matches('.muestra2') && !b.querySelector('svg')) out.push(b.dataset.k);
  return out;
}
// (i) contraste: cada texto y cada icono de la cabecera, la banda y las hojas contra el fondo que tiene detrás
function CONTRASTE() {
  const rgb = s => { const m = s.match(/[\d.]+/g); return m ? m.map(Number) : [0, 0, 0, 0]; };
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const fondo = n => { let capas = []; for (let p = n; p; p = p.parentElement) { const c = rgb(getComputedStyle(p).backgroundColor); if (c[3] === undefined) c[3] = 1; if (c[3] > 0) capas.push(c); if (c[3] >= 1) break; } let base = [255, 255, 255]; const bh = rgb(getComputedStyle(document.documentElement).backgroundColor); if ((bh[3] ?? 1) > 0) base = bh.slice(0, 3); for (const c of capas.reverse()) base = base.map((v, i) => v * (1 - c[3]) + c[i] * c[3]); return base; };
  const peor = [], medidos = [];
  const mira = (n, que) => { if (!n.getClientRects().length) return; const s = getComputedStyle(n); if (s.visibility === 'hidden' || +s.opacity < .99) return; const c = rgb(s.color), f = fondo(n), a = lum(c), b = lum(f), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05); medidos.push(k); if (k < 4.5) peor.push(que + ' ' + (n.dataset?.k || n.id || n.textContent).toString().trim().slice(0, 24) + ' ' + k.toFixed(2)); };
  for (const n of document.querySelectorAll('.barra button:not(:disabled), .barra strong, #rail button:not(:disabled), #mobileTools button:not(:disabled):not(.ficha), #mobileTools h3, .hoja-cabeza strong, #home .seccion span, #enBlanco, .proyecto .pie b, .proyecto .pie small, #aviso span, #aviso button, #deskPanel button:not(:disabled):not(.ficha)')) {
    if (n.closest('.ficha') || n.matches('.muestra2, .bj-mini, .bj-cat') && !n.textContent.trim()) continue;
    // (lo que se lee: el rótulo de la tecla, o la tecla misma si solo lleva icono; las fichas son dibujo, su texto va aparte)
    const sp = n.querySelector(':scope > span');
    mira(sp && sp.textContent.trim() ? sp : n, n.tagName.toLowerCase());
  }
  for (const n of document.querySelectorAll('.rejilla .ficha span, .bj-fila button span, .bj-cat span')) mira(n, 'rótulo');
  return { peor, n: medidos.length, min: +Math.min(...medidos).toFixed(2) };
}

async function telefono(browser, url, W, H, piel, errores) {
  const context = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, serviceWorkers: 'block', acceptDownloads: true });
  await context.addInitScript(([p, t]) => { try { if (!sessionStorage.getItem('prueba.piel')) { localStorage.setItem('flip.piel', p); localStorage.setItem('flip.rollo.carcasa', t === 'oscuro' ? 'oscuro' : 'principal'); sessionStorage.setItem('prueba.piel', '1'); } } catch (_) {} }, piel);
  const page = await context.newPage();
  page.on('pageerror', e => errores.push(W + ': ' + String(e.message || e).slice(0, 240)));
  let cdp = await context.newCDPSession(page);
  const tam = W + '×' + H, i395 = W >= 390 ? 0 : 1;
  const ev = (f, a) => page.evaluate(f, a);
  const espera = ms => page.waitForTimeout(ms);
  const until = async (fn, arg, ms = 15000) => { await page.waitForFunction(fn, arg, { timeout: ms }); };
  // ── la cuenta: toques de verdad (CDP táctil), deslizamientos y gestos sobre el lienzo ──
  let K = null; const costos = {};
  const empieza = n => { K = { n, t: 0, d: 0, g: 0, camino: [] }; };
  const termina = () => { const r = { toques: K.t, desl: K.d, gestos: K.g, total: K.t + K.d + K.g, camino: K.camino.join(' → ') }; costos[K.n] = r; K = null; return r; };
  const punto = sel => page.locator(sel).filter({ visible: true }).first().evaluate(n => {
    const b = n.getBoundingClientRect(); let l = b.left, t = b.top, r = b.right, bo = b.bottom;
    for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowY)) { const q = p.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); r = Math.min(r, q.right); bo = Math.min(bo, q.bottom); } }
    return { x: (Math.max(l, 0) + Math.min(r, innerWidth)) / 2, y: (Math.max(t, 0) + Math.min(bo, innerHeight)) / 2, entera: bo - t >= b.height - 1, cont: !!n.closest('.cuerpo-hoja, .bj-cuerpo') };
  });
  const dedo = async (pts, pasos = 6) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1], id: 1 }] });
    for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i]; for (let s = 1; s <= pasos; s++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: ax + (bx - ax) * s / pasos, y: ay + (by - ay) * s / pasos, id: 1 }] }); await espera(16); } }
    await espera(110); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await espera(250);
  };
  // (una opción fuera de la vista dentro de una hoja: el dedo la sube, como lo haría una persona; cada vez cuenta)
  const alcanza = async sel => {
    for (let i = 0; i < 8; i++) {
      const p = await punto(sel); if (p.entera) return;
      const caja = await page.locator(sel).filter({ visible: true }).first().evaluate(n => { const c = n.closest('.cuerpo-hoja, .bj-cuerpo'); const q = c.getBoundingClientRect(), b = n.getBoundingClientRect(); return { x: q.left + q.width / 2, y0: q.bottom - 10, sube: Math.min(q.height - 20, b.bottom - q.bottom + 30) }; });   // (un deslizamiento: de abajo hacia arriba de la hoja, lo que haga falta)
      if (K) { K.d++; K.camino.push('⇅'); }
      await dedo([[caja.x, caja.y0], [caja.x, caja.y0 - Math.max(40, caja.sube)]], 8);
    }
    throw new Error('no llegó a la vista: ' + sel);
  };
  const toca = async (sel, nombre, ms = 350) => {
    await page.locator(sel).filter({ visible: true }).first().waitFor({ timeout: 8000 });
    await alcanza(sel);
    const p = await punto(sel);
    if (K) { K.t++; K.camino.push(nombre || sel); }
    await page.touchscreen.tap(p.x, p.y); await espera(ms);
  };
  const mide = async (estado) => {
    const t = await ev(TECLAS), l = await ev(LATERAL);
    assert.deepEqual(t.chicas, [], tam + ' · ' + estado + ': toda tecla ≥ 44 × 44: ' + JSON.stringify(t.chicas));
    assert.deepEqual(t.encima, [], tam + ' · ' + estado + ': ningún par encimado: ' + JSON.stringify(t.encima));
    assert.deepEqual(l, [], tam + ' · ' + estado + ': ninguna lista se corre de lado: ' + JSON.stringify(l));
    return t.n;
  };
  const pintadas = () => until(() => Fichas.pendientes() === 0 || [...document.querySelectorAll('.ficha canvas')].every(c => c.__sello === c.__quiere || !c.getClientRects().length), null, 12000).catch(() => {});

  await page.goto(url);
  await until(() => !document.body.dataset.cargando);
  // i · la piel de la app: las llaves de la app, sin cambiarlas
  const ap = await ev(() => ({ piel: document.body.dataset.piel, tema: document.body.dataset.tema, llave: localStorage.getItem('flip.piel'), fondo: getComputedStyle(document.body).backgroundColor, meta: document.getElementById('colorTema').content }));
  assert.ok(ap.piel === piel[0] && ap.tema === piel[1] && ap.llave === piel[0], tam + ' · la página toma la piel y el tema de la app: ' + JSON.stringify(ap));
  await toca('#enBlanco', 'NUEVO', 600);
  await until(() => state.view === 'editor' && art.width > 100);
  // a · AÑADIR
  const anadir = await ev(() => { const f = document.querySelector('#rail .anadir'); return { teclas: [...f.children].map(b => b.dataset.k), lateral: f.scrollWidth > f.clientWidth + 1 }; });
  assert.deepEqual(anadir, { teclas: ['texto', 'pegatina', 'foto', 'pincel', 'fondo', 'pieza'], lateral: false }, tam + ' · AÑADIR: seis teclas, sin desplazamiento');
  // g · la pieza en reposo: a todo el ancho menos 8 px por lado, 4:5
  const reposo = await ev(PIEZA);
  assert.ok(reposo.w >= W - 16 - 1 && reposo.h >= Math.floor((W - 16) * 1.25) - 1, tam + ' · la pieza en reposo ≥ ' + (W - 16) + ' × ' + Math.floor((W - 16) * 1.25) + ': ' + JSON.stringify(reposo));
  await mide('AÑADIR');
  // texto
  await toca('#rail [data-k=texto]', 'TEXTO', 500);
  await page.keyboard.type('HOLA MUNDO'); await espera(500);
  await mide('escribiendo');
  await toca('#rail [data-k=listo]', '✓ LISTO');
  // b · con una capa elegida: la cabecera de ocho y dos filas abajo
  const cab = await ev(() => [...document.querySelectorAll('.barra button')].filter(b => b.getClientRects().length).map(b => b.id));
  assert.deepEqual(cab, ['soltarCapa', 'borrarCapa', 'duplicarCapa', 'adelanteCapa', 'atrasCapa', 'verCapas', 'undo', 'redo'].filter(x => cab.includes(x)).length === 8 ? cab : [], tam + ' · la cabecera con una capa elegida: ' + cab);
  const orden = await ev(() => [...document.querySelectorAll('.barra button')].filter(b => b.getClientRects().length).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map(b => b.id));
  assert.deepEqual(orden, ['soltarCapa', 'borrarCapa', 'duplicarCapa', 'adelanteCapa', 'atrasCapa', 'verCapas', 'undo', 'redo'], tam + ' · ✓ · BORRAR · DUPLICAR · ADELANTE · ATRÁS · CAPAS · ↶ ↷ (sin candado): ' + orden);
  const filas = await ev(FILAS);
  assert.ok(filas.abajo <= 2 && filas.cabecera, tam + ' · con una capa elegida: cabecera y ≤ 2 filas abajo: ' + JSON.stringify(filas));
  await pintadas();
  await mide('capa elegida (LETRA)');
  // e · LETRA: cada ficha en su familia (dos fichas, píxeles distintos)
  const letras = await ev(() => { const c = [...document.querySelectorAll('#rail .viva.fichas .ficha canvas')]; const px = k => Array.from(k.getContext('2d').getImageData(0, 0, k.width, k.height).data); const a = px(c[0]), b = px(c[1]); let d = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) d++; return { n: c.length, distintos: d, llaves: c.map(x => x.__capa) }; });
  assert.ok(letras.n >= 4 && letras.distintos > 200, tam + ' · LETRA: cada ficha dibuja el texto en su familia: ' + JSON.stringify(letras));
  assert.ok(letras.llaves.every(k => /^ficha:/.test(k)) && new Set(letras.llaves).size === letras.n, tam + ' · cada ficha con su llave de caché: ' + letras.llaves);
  assert.deepEqual(await ev(A_CIEGAS), [], tam + ' · LETRA: ninguna opción a ciegas');
  const familias = await ev(() => Riel.letrasCapa().map(l => String(l.valor)));
  // f · letra: la 1.ª, la 8.ª y la última
  for (const [nombre, i] of [['letra 1.ª', 0], ['letra 8.ª', 7], ['letra última', familias.length - 1]]) {
    if (await ev(() => panel === 'todas')) await page.locator('#mobileTools [data-k=cerrar]').first().tap();
    await espera(250);
    empieza(nombre);
    const id = familias[i], enFila = await page.locator('#rail [data-k="op-' + id + '"]').filter({ visible: true }).count();
    if (!enFila) {
      if (i === 7) { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await ev(() => { window.__c = []; let p = performance.now(); const f = t => { if (!window.__c) return; window.__c.push(t - p); p = t; requestAnimationFrame(f); }; requestAnimationFrame(f); }); }
      await toca('#rail [data-k=todas]', '▦ TODAS', 900);
      if (i === 7) { await espera(900); costos['(j) abrir la hoja LETRA'] = await ev(() => { const c = window.__c.slice(1); window.__c = null; return { cuadros: c.length, max: +Math.max(...c).toFixed(1), sobre50: c.filter(x => x > 50).length }; }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); }
    }
    await toca((enFila ? '#rail' : '#mobileTools .rejilla:not(.recientes)') + ' [data-k="op-' + id + '"]', 'letra ' + id);
    assert.equal(await ev(() => String(object().letra)), id, tam + ' · ' + nombre + ' puesta');
    termina();
    if (i === 7) {
      // g · con la hoja abierta la pieza no baja del tope; e · las fichas de la hoja, dibujadas
      const p = await ev(PIEZA); costos['(g) pieza con la hoja LETRA'] = p;
      assert.ok(p.pct >= (W >= 390 ? 47 : 43), tam + ' · con la hoja abierta la pieza mide ≥ ' + (W >= 390 ? 47 : 43) + ' % del alto: ' + JSON.stringify(p));
      await pintadas(); await mide('hoja LETRA');
      assert.deepEqual(await ev(A_CIEGAS), [], tam + ' · la hoja LETRA: ninguna opción a ciegas');
      const cursiva = await ev(() => !!document.querySelector('#mobileTools [data-k=peso]'));
      assert.ok(cursiva, tam + ' · PESO en la cabeza de la hoja LETRA');
    }
  }
  if (await ev(() => panel === 'todas')) await page.locator('#mobileTools [data-k=cerrar]').first().tap();
  await espera(300);
  // color de la paleta y color libre
  empieza('color de paleta');
  await toca('#rail [data-k=tab-color-color]', 'COLOR');
  const hex = await ev(() => Dibujo.paletteOf(state.doc)[3]);
  await toca('#rail [data-k=tinta-2]', 'tinta 3');
  assert.equal(await ev(() => object().color), hex, tam + ' · el color de la paleta puesto');
  termina();
  await mide('COLOR');
  empieza('color libre');
  const e = await page.locator('#rail .espectro').boundingBox();
  K.g++; K.camino.push('✋ espectro');
  await dedo([[e.x + e.width * .5, e.y + e.height / 2], [e.x + e.width * .15, e.y + e.height / 2 - 30], [e.x + e.width * .62, e.y + e.height / 2 - 10]]);
  const libre = await ev(() => ({ color: object().color, propio: !Dibujo.paletteOf(state.doc).includes(object().color) }));
  assert.ok(/^#[0-9a-f]{6}$/.test(libre.color) && libre.propio, tam + ' · un gesto da un color libre: ' + JSON.stringify(libre));
  termina();
  // EFECTO, MOVER, FORMA, MÁS: dibujos y teclas
  for (const t of ['tab-efecto', 'tab-mover', 'tab-forma', 'tab-mas']) {
    await toca('#rail [data-k=' + t + ']', t, 500); await pintadas();
    await mide(t);
    assert.deepEqual(await ev(A_CIEGAS), [], tam + ' · ' + t + ': ninguna opción a ciegas');
  }
  // j · arrastrar la capa con la fila viva a la vista (EFECTO), CPU ×4
  await toca('#rail [data-k=tab-efecto]', 'EFECTO', 600); await pintadas();
  {
    const c = await ev(() => { const o = object(), r = art.getBoundingClientRect(), k = r.width / art.width, b = Lienzo.caja(o, state.doc, art.width, art.height); return [r.left + b.x * k, r.top + b.y * k]; });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await ev(() => { window.__c = []; let p = performance.now(); const f = t => { if (!window.__c) return; window.__c.push(t - p); p = t; requestAnimationFrame(f); }; requestAnimationFrame(f); });
    await dedo([c, [c[0] + 40, c[1] + 50], [c[0] - 30, c[1] + 20], c], 10);
    await espera(400);
    costos['(j) arrastrar la capa con la fila viva'] = await ev(() => { const c = window.__c.slice(1); window.__c = null; return { cuadros: c.length, max: +Math.max(...c).toFixed(1), sobre50: c.filter(x => x > 50).length }; });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  }
  // pegatinas y estampilla
  const pegatina = async (nombre, cat, ultima) => {
    await toca('#soltarCapa', '✓'); empieza(nombre);
    if (!ultima) { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await ev(() => { window.__c = []; let p = performance.now(); const f = t => { if (!window.__c) return; window.__c.push(t - p); p = t; requestAnimationFrame(f); }; requestAnimationFrame(f); }); }
    await toca('#rail [data-k=pegatina]', 'PEGATINA', 900);
    if (!ultima) {
      await espera(900); costos['(j) abrir la hoja PEGATINA'] = await ev(() => { const c = window.__c.slice(1); window.__c = null; return { cuadros: c.length, max: +Math.max(...c).toFixed(1), sobre50: c.filter(x => x > 50).length }; });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      const p = await ev(PIEZA); costos['(g) pieza con la hoja PEGATINA'] = p;
      assert.ok(p.pct >= (W >= 390 ? 47 : 43), tam + ' · con la hoja PEGATINA la pieza mide ≥ ' + (W >= 390 ? 47 : 43) + ' %: ' + JSON.stringify(p));
      await espera(600); await mide('hoja PEGATINA');
    }
    if (cat) await toca('.bj-cat[data-cat=' + cat + ']', 'categoría ' + cat, 900);
    const n0 = await ev(() => state.doc.objects.length);
    const sel = '.bj-cuerpo .bj-fila:not(.recientes) .bj-mini' + (ultima ? ':last-child' : '');
    await toca(sel, 'pegatina', 900);
    assert.equal(await ev(() => state.doc.objects.length), n0 + 1, tam + ' · ' + nombre + ': la pegatina entra');
    termina();
  };
  await pegatina('pegatina primera', null, false);
  await pegatina('pegatina última del último grupo', 'signos', true);
  assert.equal(await ev(() => object()?.figura), 'banderin', tam + ' · la última de SIGNOS es el BANDERÍN');
  await toca('#soltarCapa', '✓');
  empieza('estampilla');
  await toca('#rail [data-k=pegatina]', 'PEGATINA', 800);
  await toca('.bj-cat[data-cat=estampillas]', 'ESTAMPILLAS', 2200);
  await espera(800);
  assert.deepEqual(await ev(A_CIEGAS), [], tam + ' · las estampillas: ninguna a ciegas');
  await toca('.bj-cuerpo .bj-fila:not(.recientes) .bj-mini', 'la primera plantilla', 1200);
  assert.equal(await ev(() => object()?.tipo), 'estampilla', tam + ' · la estampilla es una capa');
  termina();
  // al fondo: CAPAS + arrastrar la asa de la de arriba hasta abajo
  const ids = await ev(() => state.doc.objects.map(o => o.id));
  assert.ok(ids.length >= 4, tam + ' · cuatro capas o más: ' + ids.length);
  empieza('al fondo');
  await toca('#verCapas', 'CAPAS', 700);
  {
    const p = await ev(PIEZA); costos['(g) pieza con la hoja CAPAS'] = p;
    assert.ok(p.pct >= (W >= 390 ? 47 : 43), tam + ' · con CAPAS la pieza mide ≥ ' + (W >= 390 ? 47 : 43) + ' %: ' + JSON.stringify(p));
    await mide('hoja CAPAS');
    assert.ok(await ev(() => document.querySelectorAll('.pila .capa-fila .cand').length >= 3), tam + ' · el CANDADO de cada capa, en la pila de CAPAS');
    const asa = await page.locator('.pila .capa-fila .asa').first().boundingBox(), ult = await page.locator('.pila .capa-fila:not(.fija)').last().boundingBox();
    K.g++; K.camino.push('✋ asa hasta abajo');
    await dedo([[asa.x + asa.width / 2, asa.y + asa.height / 2], [asa.x + asa.width / 2, ult.y + ult.height * .8]], 12);
  }
  assert.equal(await ev(() => state.doc.objects[0].id), ids.at(-1), tam + ' · la de arriba quedó al fondo');
  termina();
  await toca('#verCapas', 'CAPAS');
  // borrar la elegida
  await ev(id => { selected = id; info(); drawRail(); }, ids.at(-2));
  await espera(250);
  empieza('borrar');
  await toca('#borrarCapa', 'BORRAR');
  assert.equal(await ev(() => state.doc.objects.length), ids.length - 1, tam + ' · BORRAR de un toque');
  termina();
  // fondo de color y de foto
  empieza('fondo color');
  await toca('#rail [data-k=fondo]', 'FONDO', 500);
  await mide('FONDO');
  const tinta = await ev(() => Dibujo.paletteOf(state.doc)[4]);
  await toca('#rail [data-k=tinta-3]', 'tinta 4');
  assert.equal(await ev(() => Dibujo.paletteOf(state.doc)[1]), tinta, tam + ' · el fondo toma la tinta');
  termina();
  await toca('#soltarModo', '✓');
  empieza('fondo foto');
  await toca('#rail [data-k=fondo]', 'FONDO', 500);
  const chooser = page.waitForEvent('filechooser', { timeout: 6000 });
  await toca('#rail [data-k=tab-foto]', 'FOTO');
  const png = await ev(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 800; const g = c.getContext('2d'); g.fillStyle = '#284e7a'; g.fillRect(0, 0, 600, 800); g.fillStyle = '#e9b44c'; g.beginPath(); g.arc(300, 380, 160, 0, 7); g.fill(); return c.toDataURL('image/png').split(',')[1]; });
  await (await chooser).setFiles({ name: 'fondo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await until(() => state.doc.fondo?.tipo === 'imagen', null, 10000);
  termina();
  await espera(400); await pintadas();
  await mide('FONDO › FOTO');
  assert.deepEqual(await ev(A_CIEGAS), [], tam + ' · FONDO › FOTO: ninguna a ciegas');
  // el encuadre de la foto de fondo: un dedo sobre la pieza la mueve
  {
    const r = await ev(() => { const a = art.getBoundingClientRect(); return [a.left + a.width / 2, a.top + a.height / 2]; }), x0 = await ev(() => state.doc.fondo.y);
    await ev(() => { state.doc.fondo.escala = 1.6; editorDirty = true; });
    await dedo([r, [r[0], r[1] - 60]]);
    assert.notEqual(await ev(() => state.doc.fondo.y), x0, tam + ' · con FONDO › FOTO, el dedo encuadra la foto');
  }
  await toca('#soltarModo', '✓');
  // PIEZA: REVELAR, ACABADO (dibujados), TINTAS; JUEGO en dos toques
  await toca('#rail [data-k=pieza]', 'PIEZA', 800);
  for (const t of ['tab-paleta', 'tab-revelar', 'tab-pieza-finish', 'tab-tintas']) {
    await toca('#rail [data-k=' + t + ']', t, 600); await pintadas(); await mide('PIEZA · ' + t);
    assert.deepEqual(await ev(A_CIEGAS), [], tam + ' · PIEZA › ' + t + ': ninguna opción a ciegas');
  }
  await toca('#soltarModo', '✓');
  await toca('#formato', 'FORMATO', 700); await pintadas();
  await mide('hoja FORMATO');
  assert.deepEqual(await ev(A_CIEGAS), [], tam + ' · FORMATO: ninguna opción a ciegas');
  await toca('#mobileTools [data-k=cerrar]', '✓');
  // PINCEL: puntas dibujadas, sin desplazamiento, GROSOR, COLOR y RELLENO
  await toca('#rail [data-k=pincel]', 'PINCEL', 600); await pintadas();
  await mide('PINCEL');
  assert.deepEqual(await ev(A_CIEGAS), [], tam + ' · las puntas del pincel: ninguna a ciegas');
  const pin = await ev(() => ({ tabs: [...document.querySelectorAll('#rail .pestanas button')].map(b => b.dataset.k), filas: [...document.querySelectorAll('#rail > *')].length }));
  assert.deepEqual(pin.tabs, ['tab-punta', 'tab-grosor', 'tab-color', 'tab-relleno', 'listo'], tam + ' · PINCEL: PUNTA · GROSOR · COLOR · RELLENO · ✓');
  assert.ok(pin.filas === 2, tam + ' · PINCEL en dos filas: ' + pin.filas);
  await toca('#rail [data-k=todas]', 'TODAS', 600); await pintadas();
  assert.equal(await ev(() => document.querySelectorAll('#mobileTools .rejilla:not(.recientes) .ficha').length), 8, tam + ' · TODAS las puntas: 8');
  await toca('#mobileTools [data-k=op-trama]', 'TRAMA');
  await toca('#mobileTools [data-k=cerrar]', '✓');
  for (const t of ['tab-grosor', 'tab-color']) { await toca('#rail [data-k=' + t + ']', t, 400); await mide('PINCEL · ' + t); }
  await toca('#rail [data-k=tab-relleno]', 'RELLENO');
  assert.equal(await ev(() => document.querySelector('#rail [data-k=tab-relleno]').getAttribute('aria-pressed')), 'false', tam + ' · RELLENO cicla (la TRAMA viene con relleno)');
  await toca('#rail [data-k=listo]', '✓ LISTO');
  // 5 · el nombre del proyecto se lee (≥ 8 letras) sin bajar de 44 px
  await ev(() => { const p = proyectos.get(state.id); p.nombre = 'MI CARTEL GRANDE'; p.nombrado = true; info(); });
  const nombre = await ev(() => { const b = document.getElementById('docTitle'), s = getComputedStyle(b), c = document.createElement('canvas').getContext('2d'); c.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily; return { cabe: b.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), ocho: c.measureText('MI CARTE').width }; });
  assert.ok(nombre.cabe >= nombre.ocho, tam + ' · el nombre del proyecto deja leer ≥ 8 letras: ' + JSON.stringify(nombre));
  await mide('cabecera sin capa');
  // 9 · SACAR de un toque: el aviso dura ≥ 4 s y no tapa la pieza; VER › lo abre
  empieza('sacar y ver');
  await toca('#out', 'SACAR', 300);
  await until(() => /EN EL CARRETE/.test(document.getElementById('aviso').textContent) && !document.getElementById('aviso').hidden, null, 60000);
  const av = await ev(() => { const a = document.getElementById('aviso').getBoundingClientRect(), p = art.getBoundingClientRect(); return { tapa: !(a.bottom <= p.top || a.top >= p.bottom || a.right <= p.left || a.left >= p.right), alto: Math.round(a.height) }; });
  assert.ok(!av.tapa && av.alto >= 44, tam + ' · el aviso EN EL CARRETE no tapa la pieza: ' + JSON.stringify(av));
  await espera(4100);
  assert.ok(await ev(() => !document.getElementById('aviso').hidden), tam + ' · el aviso sigue a los 4 s');
  await toca('#avisoVer', 'VER ›', 1200);
  assert.ok(await ev(() => !!document.querySelector('#reelPreview img, #reelPreview video')), tam + ' · VER › enseña lo sacado');
  termina();
  await ev(() => { panel = ''; drawRail(); });
  empieza('juego completo');
  await toca('#rail [data-k=pieza]', 'PIEZA', 500);
  await toca('#juegoPieza', 'JUEGO', 300);
  await until(() => /EN EL CARRETE/.test(document.getElementById('aviso').textContent) && !document.getElementById('aviso').hidden, null, 120000);
  const juego = await ev(async () => (await Carrete.all())[0].files.filter(f => f.blob.type === 'image/png').length);
  assert.ok(juego >= 5, tam + ' · JUEGO COMPLETO en dos toques (PIEZA › JUEGO): la pieza en los cinco formatos: ' + juego);
  termina();
  await toca('#soltarModo', '✓');
  // reabrir
  empieza('reabrir');
  const idp = await ev(() => state.id);
  await toca('#back', '‹', 900);
  await until(() => state.view === 'home');
  await mide('portada');
  await toca('#lista .proyecto[data-id="' + idp + '"] .abre', 'el proyecto', 900);
  await until(id => state.view === 'editor' && state.id === id, idp);
  termina();
  // i · el contraste en estos estados
  const contrastes = {};
  for (const [nom, prep] of [['banda', null], ['hoja', 'todas'], ['portada', 'home']]) {
    if (prep === 'todas') { await ev(() => { selected = state.doc.objects.find(o => o.tipo === 'texto').id; info(); drawRail(); }); await toca('#rail [data-k=todas]', 'TODAS', 600); }
    if (prep === 'home') { await ev(() => { panel = ''; selected = null; drawRail(); }); await toca('#back', '‹', 600); }
    const c = await ev(CONTRASTE); contrastes[nom] = c.min;
    assert.deepEqual(c.peor, [], tam + ' · contraste ≥ 4.5:1 (' + piel.join(' ') + ', ' + nom + '): ' + JSON.stringify(c.peor));
  }
  // f · los topes
  for (const [n, r] of Object.entries(costos)) if (TOPES[n]) assert.ok(r.total <= TOPES[n][i395], tam + ' · ' + n + ': ' + r.total + ' ≤ ' + TOPES[n][i395] + ' (' + r.camino + ')');
  for (const k of ['(j) abrir la hoja LETRA', '(j) abrir la hoja PEGATINA', '(j) arrastrar la capa con la fila viva']) if (costos[k]) assert.ok(costos[k].sobre50 === 0, tam + ' · ' + k + ': ningún cuadro de más de 50 ms con CPU ×4: ' + JSON.stringify(costos[k]));
  step(tam + ' · tareas, teclas, listas, dibujos, pieza, cuadros y contraste (' + piel.join(' ') + ')', { costos: Object.fromEntries(Object.entries(costos).map(([k, v]) => [k, v.total ?? v])), contrastes });
  await context.close();
  return costos;
}

// h · la entrada por contrato
async function entrada(browser, url, errores) {
  const context = await browser.newContext({ viewport: { width: 395, height: 821 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', e => errores.push('entrada: ' + String(e.message || e).slice(0, 240)));
  const ev = (f, a) => page.evaluate(f, a);
  const listo = () => page.waitForFunction(() => !document.body.dataset.cargando && typeof state !== 'undefined', null, { timeout: 20000 });
  await page.goto(url); await listo();
  // foto: el formato según la proporción de la foto, con su nombre
  const fotoId = await ev(async () => { const c = document.createElement('canvas'); c.width = 1600; c.height = 900; const g = c.getContext('2d'); g.fillStyle = '#b9472f'; g.fillRect(0, 0, 1600, 900); const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .8)); return flipProyectos.guardaFoto(b); });
  await ev(id => sessionStorage.setItem('flip.estudio2.entra', JSON.stringify({ que: 'foto', fotoId: id, nombre: 'DE LA APP' })), fotoId);
  await page.reload(); await listo();
  await page.waitForFunction(id => state.view === 'editor' && state.doc?.fondo?.fotoId === id && !!Dibujo.imagen(id), fotoId, { timeout: 10000 });
  await page.waitForFunction(() => art.getContext('2d').getImageData(art.width / 2 | 0, art.height / 2 | 0, 1, 1).data[3] > 0, null, { timeout: 5000 }).catch(() => {});   // (la pieza se pinta en el cuadro siguiente)
  const f = await ev(() => ({ formato: state.doc.format, fondo: state.doc.fondo.tipo, nombre: document.getElementById('docTitle').textContent, llave: sessionStorage.getItem('flip.estudio2.entra'), px: [...art.getContext('2d').getImageData(art.width / 2 | 0, art.height / 2 | 0, 1, 1).data].slice(0, 3) }));
  assert.ok(f.formato === 3 && f.fondo === 'imagen' && f.nombre === 'DE LA APP' && f.llave === null && f.px[0] > 150 && f.px[2] < 90, 'una foto 16:9 abre un proyecto PORTADA 16:9 con la foto de fondo y su nombre; la llave se consume: ' + JSON.stringify(f));
  const idFoto = await ev(() => state.id);
  // (la limpieza de fotos del arranque no se lleva la foto del encargo: sigue en la base, y tras recargar también)
  await page.waitForTimeout(1500);
  const sigue = async id => ev(async id => !!(await flipProyectos.foto(id)), id);
  assert.ok(await sigue(fotoId), 'la foto del encargo sigue en la base después de la limpieza del arranque');
  await page.reload(); await listo(); await page.waitForTimeout(1200);
  const tras = await ev(async ([id, p]) => ({ foto: !!(await flipProyectos.foto(id)), proyecto: (await flipProyectos.lee(p))?.doc?.fondo?.fotoId === id, llave: sessionStorage.getItem('flip.estudio2.entra') }), [fotoId, idFoto]);
  assert.deepEqual(tras, { foto: true, proyecto: true, llave: null }, 'tras recargar: el proyecto guardado con su foto, la foto en la base y el encargo de un solo uso: ' + JSON.stringify(tras));
  // proyecto: abre ese
  await ev(() => sale('home'));
  await ev(id => sessionStorage.setItem('flip.estudio2.entra', JSON.stringify({ que: 'proyecto', id })), idFoto);
  await page.reload(); await listo();
  await page.waitForFunction(id => state.view === 'editor' && state.id === id, idFoto, { timeout: 10000 });
  // la llave vieja (EDITAR A FONDO)
  await ev(() => sale('home'));
  await ev(id => { localStorage.removeItem('flip.estudio2.inicio'); sessionStorage.setItem('flip.estudio2.abrir', id); }, idFoto);
  await page.reload(); await listo();
  await page.waitForFunction(id => state.view === 'editor' && state.id === id, idFoto, { timeout: 10000 });
  // video que no se puede leer (con la pieza V, Fondo.video existe: estos bytes no son un video), no truena: pieza en
  // blanco y un aviso
  const n0 = await ev(async () => (await flipProyectos.lista()).length);
  // (un video propio, que ningún proyecto usa todavía: la página no lo borra)
  const videoId = await ev(() => flipProyectos.guardaFoto(new Blob([new Uint8Array(4096).fill(7)], { type: 'video/mp4' })));
  await ev(id => sessionStorage.setItem('flip.estudio2.entra', JSON.stringify({ que: 'foto', fotoId: id, nombre: 'UN VIDEO', medio: 'video' })), videoId);
  await page.reload(); await listo();
  await page.waitForFunction(() => state.view === 'editor' && state.doc.objects.length === 0 && !state.doc.fondo?.fotoId, null, { timeout: 10000 });
  // (se guarda un instante después; waitForFunction no espera a un predicado async: se pregunta en vueltas)
  for (let i = 0; i < 40 && !(await ev(async () => (await flipProyectos.lista()).some(p => p.nombre === 'UN VIDEO'))); i++) await page.waitForTimeout(200);
  const vid = await ev(async () => { const l = await flipProyectos.lista(), p = l.find(x => x.nombre === 'UN VIDEO'); return { aviso: document.getElementById('aviso').textContent, n: l.length, guardado: !!p, video: p?.aux?.video?.fotoId, nombre: document.getElementById('docTitle').textContent }; });
  assert.ok(/NO SE PUDO LEER EL VIDEO · PIEZA EN BLANCO/.test(vid.aviso) && vid.guardado && vid.video === videoId && vid.n >= n0 + 1 && vid.nombre === 'UN VIDEO', 'con medio:video y un video ilegible: proyecto en blanco, guardado con su nombre y el video anotado, y un aviso: ' + JSON.stringify({ ...vid, n0 }));
  await page.waitForTimeout(1200);
  await page.reload(); await listo(); await page.waitForTimeout(1200);
  assert.ok(await ev(async id => !!(await flipProyectos.foto(id)) && sessionStorage.getItem('flip.estudio2.entra') === null, videoId), 'el video del encargo sigue en la base tras la limpieza y al recargar; el encargo se consumió');
  // video con su enganche: lo llama con el id (un espía sobre el Fondo.video de la pieza V, puesto al cargar la página)
  await context.addInitScript(() => { addEventListener('DOMContentLoaded', () => { const real = Fondo.video; Fondo.video = id => { window.__video = id; return real(id); }; }); });
  await ev(id => sessionStorage.setItem('flip.estudio2.entra', JSON.stringify({ que: 'foto', fotoId: id, medio: 'video' })), fotoId);
  await page.reload(); await listo();
  await page.waitForFunction(id => window.__video === id && state.view === 'editor', fotoId, { timeout: 10000 });
  // estampilla: proyecto nuevo con la capa elegida
  await ev(() => sessionStorage.setItem('flip.estudio2.entra', JSON.stringify({ que: 'estampilla', design: { pliego: 1, sel: 0, stamps: [{ plantilla: 'SOL', paleta: 'MAR' }] } })));
  await page.reload(); await listo();
  await page.waitForFunction(() => state.view === 'editor' && object()?.tipo === 'estampilla', null, { timeout: 10000 });
  const est = await ev(() => ({ plantilla: object().e.plantilla, capas: state.doc.objects.length, pasos: previous.length }));
  assert.ok(est.plantilla === 'SOL' && est.capas === 1 && est.pasos <= 1, 'una estampilla de la app entra (Estampilla.entra) como capa elegida, una sola: ' + JSON.stringify(est));
  // textura: con su enganche (Fondo.textura de texturas-estudio.js, pieza C) y un id que el ESCÁNER no tiene, no truena:
  // pieza en blanco y un aviso (la textura de verdad, por contrato y por la interfaz: tests/estudio-capas.cjs)
  await ev(() => sessionStorage.setItem('flip.estudio2.entra', JSON.stringify({ que: 'textura', id: 'tx-1' })));
  await page.reload(); await listo();
  await page.waitForFunction(() => state.view === 'editor' && state.doc.objects.length === 0 && /NO SE ENCONTRÓ LA TEXTURA/.test(document.getElementById('aviso').textContent), null, { timeout: 10000 });
  step('la entrada por contrato: foto (formato, nombre, la foto sigue en la base, un solo uso), proyecto, la llave vieja, video sin y con su enganche (el blob no se borra), estampilla, textura', { foto: f, video: vid.aviso, estampilla: est });
  await context.close();
}

// i · las cuatro pieles: teclas, listas y contraste en los estados de siempre, y el lienzo que no cambia con la piel
async function pieles(browser, url, errores) {
  const huellas = [], minimos = {};
  for (const piel of PIELES) {
    const context = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, serviceWorkers: 'block' });
    await context.addInitScript(([p, t]) => { try { localStorage.setItem('flip.piel', p); localStorage.setItem('flip.rollo.carcasa', t === 'oscuro' ? 'oscuro' : 'principal'); } catch (_) {} }, piel);
    const page = await context.newPage();
    page.on('pageerror', e => errores.push('piel ' + piel + ': ' + String(e.message || e).slice(0, 240)));
    const ev = (f, a) => page.evaluate(f, a);
    await page.goto(url); await page.waitForFunction(() => !document.body.dataset.cargando, null, { timeout: 20000 });
    const tap = async sel => { await page.locator(sel).filter({ visible: true }).first().tap(); await page.waitForTimeout(450); };
    const c0 = await ev(CONTRASTE);
    await tap('#enBlanco');
    await ev(() => { Riel.agrega(Object.assign(Lienzo.crea('texto', { texto: 'PIEL' }, state.doc), { y: .4 })); });
    await page.waitForTimeout(300);
    const estados = [['capa elegida', null], ['MÁS', '#rail [data-k=tab-mas]'], ['hoja TODAS', '#rail [data-k=tab-letra]'], ['TODAS', '#rail [data-k=todas]']];
    const peor = [...c0.peor];
    for (const [n, sel] of estados) {
      if (sel) await tap(sel);
      const c = await ev(CONTRASTE), t = await ev(TECLAS);
      peor.push(...c.peor.map(x => n + ': ' + x));
      assert.deepEqual(t.chicas.concat(t.encima), [], piel.join(' ') + ' · ' + n + ': teclas ≥ 44 y sin encimados: ' + JSON.stringify(t));
      minimos[piel.join(' ') + ' · ' + n] = c.min;
    }
    await tap('#mobileTools [data-k=cerrar]');
    await tap('#soltarCapa');
    peor.push(...(await ev(CONTRASTE)).peor.map(x => 'AÑADIR: ' + x));
    await tap('#rail [data-k=pegatina]');
    await page.waitForTimeout(700);
    peor.push(...(await ev(CONTRASTE)).peor.map(x => 'PEGATINA: ' + x));
    assert.deepEqual(peor, [], piel.join(' ') + ' · contraste ≥ 4.5:1 en teclas y rótulos: ' + JSON.stringify(peor));
    const vista = await ev(() => { const s = getComputedStyle(document.body); return { fondo: s.backgroundColor, hoja: getComputedStyle(document.querySelector('.hoja2')).backgroundColor, stage: getComputedStyle(document.getElementById('stage')).backgroundColor, morado: ['--bed', '--key', '--ink', '--muted', '--act'].map(v => s.getPropertyValue(v).trim()) }; });
    // un solo fondo por tema: la hoja y el escenario van del color del fondo
    assert.ok(vista.hoja === vista.fondo && (vista.stage === vista.fondo || vista.stage === 'rgba(0, 0, 0, 0)'), piel.join(' ') + ' · un solo fondo por tema: ' + JSON.stringify(vista));
    // sin morados: ningún color de la piel tiene tono entre 255° y 330° con saturación de color
    const morados = vista.morado.filter(h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), c = M - m; if (c < .08) return false; const t = ((M === r ? (g - b) / c : M === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60 + 360) % 360; return t >= 255 && t <= 330; });
    assert.deepEqual(morados, [], piel.join(' ') + ' · sin morados: ' + vista.morado);
    // el lienzo no cambia con la piel
    huellas.push(await ev(() => { const c = document.createElement('canvas'); c.width = 216; c.height = 270; Dibujo.draw(c, state.doc, null, 0); const px = c.getContext('2d').getImageData(0, 0, 216, 270).data; let h = 7; for (let i = 0; i < px.length; i += 4 * 7) h = (Math.imul(h, 31) + px[i] * 3 + px[i + 1] * 5 + px[i + 2] * 7) >>> 0; return h; }));
    await context.close();
  }
  assert.equal(new Set(huellas).size, 1, 'la pieza se dibuja igual en las cuatro pieles: ' + huellas);
  step('las cuatro pieles (interfaz/objeto × claro/oscuro): teclas, contraste ≥ 4.5:1, un fondo, sin morados, el lienzo igual', minimos);
}

// 10 · la computadora: la disposición de siempre, rejilla dibujada en la columna, el teclado
async function computadora(browser, url, errores) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await context.addInitScript(() => { try { localStorage.setItem('flip.rollo.carcasa', 'oscuro'); } catch (_) {} });
  const page = await context.newPage();
  page.on('pageerror', e => errores.push('compu: ' + String(e.message || e).slice(0, 240)));
  const ev = (f, a) => page.evaluate(f, a);
  const cmd = process.platform === 'darwin' ? 'Meta' : 'Control';
  await page.goto(url); await page.waitForFunction(() => !document.body.dataset.cargando, null, { timeout: 20000 });
  await page.click('#enBlanco');
  await page.waitForFunction(() => state.view === 'editor' && art.width > 100);
  await page.waitForTimeout(800);
  const lado = await ev(() => { const a = art.getBoundingClientRect(), d = document.getElementById('desk').getBoundingClientRect(); return { izq: a.right <= d.left, columna: !!document.querySelector('#deskPanel .pieza-columna .rejilla .ficha canvas'), anadir: document.querySelectorAll('#rail .anadir button').length }; });
  assert.ok(lado.izq && lado.columna && lado.anadir === 6, 'la pieza a la izquierda, la columna a la derecha con lo de la PIEZA en rejilla dibujada, y AÑADIR abajo: ' + JSON.stringify(lado));
  const t0 = await ev(TECLAS);
  assert.deepEqual(t0.chicas.concat(t0.encima), [], 'compu: teclas ≥ 44 y sin encimados: ' + JSON.stringify(t0));
  await page.click('#rail [data-k=texto]'); await page.keyboard.type('COMPU'); await page.keyboard.press('Escape');
  await page.waitForFunction(() => !writing && !!object());
  await page.waitForTimeout(600);
  const col = await ev(() => ({ rejilla: document.querySelectorAll('#deskPanel .rejilla .ficha canvas').length, fila: document.querySelector('#rail .viva') ? getComputedStyle(document.querySelector('#rail .viva')).display : 'none' }));
  assert.ok(col.rejilla >= 18 && col.fila === 'none', 'con el texto elegido, la columna enseña la rejilla de LETRA dibujada: ' + JSON.stringify(col));
  assert.deepEqual(await ev(A_CIEGAS), [], 'compu: ninguna opción a ciegas');
  const t1 = await ev(TECLAS);
  assert.deepEqual(t1.chicas.concat(t1.encima), [], 'compu con capa: teclas ≥ 44 y sin encimados: ' + JSON.stringify(t1));
  await page.click('#deskPanel [data-k="op-2"]');
  assert.equal(await ev(() => object().letra), 2, 'un clic en la rejilla de la columna pone la letra');
  const x0 = await ev(() => object().x);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowRight');
  assert.ok(await ev(x => object().x > x, x0), 'las flechas mueven la capa');
  await page.keyboard.press(cmd + '+d');
  await page.waitForFunction(() => state.doc.objects.length === 2);
  await page.keyboard.press('Delete');
  await page.waitForFunction(() => state.doc.objects.length === 1);
  await page.keyboard.press(cmd + '+z');
  await page.waitForFunction(() => state.doc.objects.length === 2);
  if (await ev(() => !!selected)) await page.click('#soltarCapa');
  await page.click('#rail [data-k=pegatina]');
  await page.waitForFunction(() => !!document.querySelector('#deskPanel .bj-hoja'));
  const t2 = await ev(TECLAS), l2 = await ev(LATERAL);
  assert.deepEqual(t2.chicas.concat(t2.encima, l2), [], 'compu · PEGATINA en la columna: teclas, sin encimados y sin desplazamiento lateral: ' + JSON.stringify([t2, l2]));
  step('la computadora: pieza y columna como siempre, rejillas dibujadas, ⌘Z ⌘D Supr y flechas', { ...lado, ...col });
  await context.close();
}

// Los enganches (ENGANCHES.md): una pestaña nueva, una fuente de fotos, una salida de SACAR y el latido de un fondo vivo.
async function enganches(browser, url, errores) {
  const context = await browser.newContext({ viewport: { width: 395, height: 821 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', e => errores.push('enganches: ' + String(e.message || e).slice(0, 240)));
  const ev = (f, a) => page.evaluate(f, a);
  const tap = async sel => { await page.locator(sel).filter({ visible: true }).first().tap(); await page.waitForTimeout(400); };
  await page.goto(url); await page.waitForFunction(() => !document.body.dataset.cargando, null, { timeout: 20000 });
  await tap('#enBlanco');
  await ev(() => {
    Banda.registraPestana({ id: 'prueba', donde: 'capa', crea: (o, A) => o?.tipo === 'texto' ? { id: 'prueba', nombre: 'PRUEBA', icono: 'efecto', fila: rail => { const f = A.div('viva teclas'); f.append(A.tecla('hola', { texto: 'HOLA', fn: () => { window.__pestana = true; } })); rail.append(f); } } : null });
    Lienzo.bandeja().registraFuente({ id: 'prueba', nombre: 'DE PRUEBA', lista: async () => [{ id: 'uno', nombre: 'UNA', pinta: c => { const g = c.getContext('2d'); g.fillStyle = '#1b8a5a'; g.fillRect(0, 0, c.width, c.height); }, blob: async () => { const c = document.createElement('canvas'); c.width = 300; c.height = 400; const g = c.getContext('2d'); g.fillStyle = '#1b8a5a'; g.fillRect(0, 0, 300, 400); return new Promise(ok => c.toBlob(ok, 'image/png')); } }] });
    Carrete.registraSalida({ id: 'prueba', cuando: d => !!d.objects.length, saca: async ({ base }) => [{ name: base + '-extra.txt', blob: new Blob(['extra'], { type: 'text/plain' }) }] });
    Riel.agrega(Lienzo.crea('texto', { texto: 'ENGANCHE' }, state.doc));
  });
  await page.waitForTimeout(300);
  // la pestaña registrada aparece (en las pestañas o en MÁS) y funciona
  if (await page.locator('#rail [data-k=tab-prueba]').count()) await tap('#rail [data-k=tab-prueba]');
  else { await tap('#rail [data-k=tab-mas]'); await tap('#rail [data-k=tab-prueba]'); }
  await tap('#rail [data-k=hola]');
  assert.ok(await ev(() => window.__pestana === true), 'una pestaña registrada desde afuera aparece y responde');
  // la fuente: en FONDO › FOTO, su ficha pone esa foto de fondo
  await tap('#soltarCapa');
  await tap('#rail [data-k=fondo]');
  await tap('#rail [data-k=tab-foto]');
  await page.waitForFunction(() => !!document.querySelector('[data-k="op-f:prueba:uno"]'), null, { timeout: 5000 });
  await tap('[data-k="op-f:prueba:uno"]');
  await page.waitForFunction(() => state.doc.fondo?.tipo === 'imagen' && !!Dibujo.imagen(state.doc.fondo.fotoId), null, { timeout: 8000 });
  await tap('#soltarModo');
  // la fuente también en la hoja de FOTO (añadir una foto como capa)
  await tap('#rail [data-k=foto]');
  await page.waitForFunction(() => [...document.querySelectorAll('.bj-hoja h3')].some(h => h.textContent === 'DE PRUEBA') && !!document.querySelector('.bj-hoja [aria-label=UNA]'), null, { timeout: 5000 });
  await tap('.bj-hoja [aria-label=UNA]');
  await page.waitForFunction(() => object()?.tipo === 'recorte', null, { timeout: 8000 });
  await tap('#soltarCapa');
  // la salida de más cae con lo demás
  await tap('#out');
  await page.waitForFunction(() => /EN EL CARRETE/.test(document.getElementById('aviso').textContent), null, { timeout: 60000 });
  const nombres = await ev(async () => (await Carrete.all())[0].files.map(f => f.name));
  assert.ok(nombres.some(n => /-extra\.txt$/.test(n)) && nombres.some(n => /\.png$/.test(n)), 'una salida registrada se suma a lo que sale: ' + nombres);
  // el latido: con la pieza quieta, la pieza se repinta a 30 cps mientras se pida
  const cuenta = () => ev(() => new Promise(ok => { const p = Gestos.pinta; let n = 0; Gestos.pinta = t => { n++; p(t); }; setTimeout(() => { Gestos.pinta = p; ok(n); }, 700); }));
  await ev(() => { panel = ''; selected = null; drawRail(); });
  await page.waitForTimeout(300);
  const quieta = await cuenta();
  await ev(() => Lienzo.api.latido('prueba', 30));
  const viva = await cuenta();
  await ev(() => Lienzo.api.latido('prueba', 0));
  const otra = await cuenta();
  assert.ok(quieta <= 2 && viva >= 14 && otra <= 2, 'el latido repinta la pieza quieta a ~30 cps solo mientras se pide: ' + JSON.stringify({ quieta, viva, otra }));
  step('los enganches: pestaña, fuente (FONDO y FOTO), salida de SACAR y latido', { salida: nombres, latido: { quieta, viva, otra } });
  await context.close();
}

(async () => {
  const srv = await sirveRaiz();
  const url = srv.url + '/docs/estudio2/';
  const browser = await launch();
  // FLIP_ESTILO=sobrio|confeti|clasico mide ese estilo; sin él, el de fábrica
  if (process.env.FLIP_ESTILO) { const nuevo = browser.newContext.bind(browser); browser.newContext = async o => { const c = await nuevo(o); await c.addInitScript(e => { try { localStorage.setItem('flip.estilo', e); } catch (_) {} }, process.env.FLIP_ESTILO); return c; }; }
  const errores = [];
  try {
    await telefono(browser, url, 395, 821, PIELES[0], errores);
    await telefono(browser, url, 360, 640, PIELES[3], errores);
    await pieles(browser, url, errores);
    await entrada(browser, url, errores);
    await enganches(browser, url, errores);
    await computadora(browser, url, errores);
    assert.deepEqual(errores, [], 'sin errores de página: ' + errores.join(' | '));
    console.log('PASS · ESTUDIO único');
  } finally {
    await browser.close();
    await srv.cierra();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
