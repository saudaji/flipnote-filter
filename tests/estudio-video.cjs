'use strict';
// ESTUDIO · FONDO DE VIDEO (docs/estudio2/video.js, pieza V de «ESTUDIO único»; CONTRATO §7): el fondo de la pieza puede
// ser un video, que corre bajo las capas mientras se edita y sale con su sonido al SACAR. Con toques de verdad.
//   a · FONDO › FOTO acepta un video del aparato (el selector pide imagen Y video) y lo guarda tal cual (mismos bytes)
//   b · la vista: el video corre bajo las capas (dos lecturas distintas con la pieza quieta; la forma de encima, igual),
//       las capas no se rehacen en cada cuadro, el encuadre lo mueve como a una foto, PAUSA / SIGUE y SONIDO
//   c · recargar conserva el video
//   d · SACAR: un video con imagen Y sonido (ffprobe) más el PNG del cuadro a la vista; un doble toque = una grabación;
//       cancelar no deja nada; un video sin sonido sale; uno de más de 120 s sale a 120 s; sin espacio, aviso y nada cambia
//   e · el cuadro más largo con la CPU ×4: el video de fondo con cuatro capas encima, quieto y arrastrando una capa
//   f · la entrada por contrato {que:'foto', fotoId, medio:'video'}: formato según el video, nombre, sin aux.video,
//       miniatura con un cuadro del video, el archivo idéntico en bytes tras la limpieza y al recargar; duplicar y borrar
//       el proyecto: el archivo se queda mientras alguien lo use y se va con el último
//   g · las tomas del carrete de FLIP como fuente: fotos en FOTO; fotos y videos en FONDO › FOTO; quitar el fondo suelta
//       el video
//   h · las cuatro pieles × temas a 395 × 821 y 360 × 640: teclas ≥ 44, nada encimado, sin desplazamiento lateral
//   Los videos de prueba los hace ffmpeg aquí mismo (en una carpeta temporal).   node tests/estudio-video.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const { launch, probe } = require('./lib/harness.cjs');
const { sirveRaiz } = require('./lib/raiz.cjs');

const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const PIELES = [['interfaz', 'claro'], ['interfaz', 'oscuro'], ['objeto', 'claro'], ['objeto', 'oscuro']];
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'flip-estudio-video-'));   // (temporales.cjs la borra al salir)
function hazVideos() {
  const ff = (nombre, args) => { const f = path.join(DIR, nombre); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args, f]); return f; };
  const h264 = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-movflags', '+faststart'];
  return {
    con: ff('con-sonido.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30:duration=3', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3:sample_rate=48000', ...h264, '-c:a', 'aac', '-b:a', '96k', '-shortest']),
    sin: ff('sin-sonido.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=2', ...h264]),
    largo: ff('largo.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=64x64:rate=2:duration=130', ...h264]),
  };
}
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const b64 = f => fs.readFileSync(f).toString('base64');
const volumen = f => Number((spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', 'volumedetect', '-vn', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.match(/mean_volume: (-?[\d.]+) dB/) || [])[1]);

// ── LO QUE SE MIDE EN LA PÁGINA (lo mismo que tests/estudio-uno.cjs) ────────────────────────────────────────────────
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
  // (un rótulo que se sale de su tecla —o del aviso— también es un encimado)
  const cortados = [];
  for (const s of document.querySelectorAll('#rail button span, #aviso > span, #aviso button')) {
    if (!vis(s)) continue;
    const r = s.getBoundingClientRect(), b = (s.matches('#aviso button') ? document.getElementById('aviso') : s.closest('button') || s.parentElement).getBoundingClientRect();
    if (r.left < b.left - 1 || r.right > b.right + 1 || r.right > innerWidth + 1) cortados.push(s.textContent.trim());
  }
  return { n: cajas.length, chicas, encima, cortados, ancho: document.documentElement.scrollWidth > innerWidth + 1 };
}
function LATERAL() {
  const out = [];
  for (const el of document.querySelectorAll('.barra, #rail, #rail *, #mobileTools, #mobileTools *, #deskPanel *')) {
    if (!el.getClientRects().length || el.clientWidth < 2) continue;
    const s = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 1 && /(auto|scroll)/.test(s.overflowX)) out.push((el.id || el.className || el.tagName).toString().slice(0, 40));
  }
  for (const b of document.querySelectorAll('#rail button, #mobileTools button, .barra button, #aviso button')) { if (!b.getClientRects().length) continue; const r = b.getBoundingClientRect(); if (r.width > 1 && (r.left < -1 || r.right > innerWidth + 1)) out.push('fuera: ' + (b.dataset.k || b.id)); }
  return out;
}
// La pieza en chico (24 × 30): para saber si se mueve.
const LEE = () => { const c = document.createElement('canvas'); c.width = 24; c.height = 30; const g = c.getContext('2d'); g.drawImage(art, 0, 0, 24, 30); const d = Array.from(g.getImageData(0, 0, 24, 30).data); c.width = 0; return d; };
const dif = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
const CENTRO = () => [...art.getContext('2d').getImageData(art.width / 2 | 0, art.height / 2 | 0, 1, 1).data].slice(0, 3);
// El archivo de la base (flip-estudio2/fotos), su huella.
const HUELLA = async id => { const b = await flipProyectos.foto(id); if (!b) return null; const h = await crypto.subtle.digest('SHA-256', await b.arrayBuffer()); return { tipo: b.type, tam: b.size, sha: [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('') }; };
// Lo último sacado, en texto base64, para mirarlo con ffprobe.
const ULTIMO = async () => { const g = (await Carrete.all())[0]; const out = []; for (const f of g.files) { const buf = new Uint8Array(await f.blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); out.push({ name: f.name, type: f.blob.type, b64: btoa(s) }); } return out; };
const CUENTAS = async () => ({ carrete: (await flipCarrete.list()).length, juegos: (await Carrete.all()).length });
async function nueva(browser, w, h, piel = PIELES[0]) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, serviceWorkers: 'block', acceptDownloads: true });
  await context.addInitScript(([p, t]) => { try { if (!sessionStorage.getItem('prueba.piel')) { localStorage.setItem('flip.piel', p); localStorage.setItem('flip.rollo.carcasa', t === 'oscuro' ? 'oscuro' : 'principal'); sessionStorage.setItem('prueba.piel', '1'); } } catch (_) {} }, piel);
  const page = await context.newPage();
  const ev = (f, a) => page.evaluate(f, a);
  const tap = async (sel, ms = 350) => { await page.locator(sel).filter({ visible: true }).first().tap(); await page.waitForTimeout(ms); };
  const listo = () => page.waitForFunction(() => !document.body.dataset.cargando && typeof state !== 'undefined', null, { timeout: 20000 });
  // (lo que se siembra en flip-estudio2/fotos va DESPUÉS de la limpieza del arranque de la página: un archivo que ningún
  //  proyecto usa, sembrado antes, se lo llevaría; el encargo de verdad lo deja la app ANTES de abrir la página)
  const asentada = () => page.waitForTimeout(1500);
  return { context, page, ev, tap, listo, asentada };
}
// Un video del aparato para el fondo, por el selector de siempre (#file con destino «fondo»).
async function alFondo(P, archivo) {
  await P.ev(() => { destinoFoto = 'fondo'; });
  await P.page.setInputFiles('#file', archivo);
}
// Espera a ver un aviso (se pregunta en vueltas: el aviso cambia mientras se saca). Devuelve los textos vistos.
async function hastaAviso(P, re, ms = 40000) {
  const vistos = new Set(), t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const t = await P.ev(() => document.getElementById('aviso').hidden ? '' : document.getElementById('aviso').textContent);
    if (t) vistos.add(t);
    if (re.test(t)) return [...vistos];
    await P.page.waitForTimeout(120);
  }
  throw new Error('no llegó el aviso ' + re + ': ' + [...vistos].join(' | '));
}
async function sacaArchivos(P, nombre) {
  const out = {};
  for (const f of await P.ev(ULTIMO)) {
    const p = path.join(DIR, nombre + (/\.png$/.test(f.name) ? '.png' : /\.mp4$/.test(f.name) ? '.mp4' : '.webm'));
    fs.writeFileSync(p, Buffer.from(f.b64, 'base64'));
    if (/^video\//.test(f.type)) out.video = { p, name: f.name, type: f.type };
    else out.png = { p, name: f.name, type: f.type };
  }
  return out;
}

// ── a · b · c · d · e: el fondo de video del aparato, la vista, recargar y SACAR (395 × 821) ─────────────────────────
async function aparato(browser, url, V, errores) {
  const P = await nueva(browser, 395, 821), { page, ev, tap } = P;
  page.on('pageerror', e => errores.push('aparato: ' + String(e.message || e).slice(0, 240)));
  await page.goto(url); await P.listo();
  await tap('#enBlanco');
  // cuatro capas: una forma verde al centro y tres textos
  await ev(() => {
    Riel.agrega(Lienzo.crea('forma', { figura: 'rect', color: '#00c853' }, state.doc));
    for (const [texto, y] of [['ARRIBA', .14], ['EN MEDIO', .3], ['ABAJO', .86]]) { const c = Lienzo.crea('texto', { texto }, state.doc); c.y = y; Riel.agrega(c); }
    selected = null; drawRail();
  });
  // a · FONDO › FOTO: sin fotos en la pieza, el selector se abre de una vez y acepta video
  await tap('#rail [data-k=fondo]');
  const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), tap('#rail [data-k=tab-foto]', 50)]);
  const acepta = await fc.element().getAttribute('accept');
  await fc.setFiles(V.con);
  await page.waitForFunction(() => state.doc.fondo?.medio === 'video' && VideoFondo.estado().cuadro && VideoFondo.estado().corre, null, { timeout: 12000 });
  const id1 = await ev(() => state.doc.fondo.fotoId);
  const guardado = await ev(HUELLA, id1);
  assert.ok(/video\//.test(acepta) && /image\//.test(acepta), 'FONDO › FOTO: el selector del aparato acepta imagen y video: ' + acepta);
  assert.deepEqual(guardado, { tipo: 'video/mp4', tam: fs.statSync(V.con).size, sha: sha(V.con) }, 'el video se guarda tal cual en flip-estudio2/fotos (mismos bytes, su tipo)');
  const doc1 = await ev(() => ({ formato: state.doc.format, fondo: state.doc.fondo, capas: state.doc.objects.length }));
  assert.ok(doc1.formato === 0 && doc1.fondo.tipo === 'imagen' && doc1.capas === 4, 'el fondo es de imagen con medio:video; el formato de la pieza no cambia: ' + JSON.stringify(doc1));
  // ya en FOTO, el encuadre lo mueve como a una foto (un dedo hacia arriba: el video 9:16 se recorta de alto en 4:5)
  assert.ok(await ev(() => Banda.encuadrando()), 'FONDO › FOTO con el video puesto: el dedo encuadra el fondo');
  const cdp = await P.context.newCDPSession(page);
  const caja = await ev(() => { const r = art.getBoundingClientRect(); return { x: r.left + r.width * .2, y: r.top + r.height * .6 }; });
  const y0 = await ev(() => state.doc.fondo.y ?? .5);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: caja.x, y: caja.y, id: 1 }] });
  for (let s = 1; s <= 8; s++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: caja.x, y: caja.y - 10 * s, id: 1 }] }); await page.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(300);
  const y1 = await ev(() => state.doc.fondo.y);
  assert.ok(y1 > y0 + .02, 'el encuadre mueve el video de fondo: ' + JSON.stringify({ y0, y1 }));
  await tap('#soltarModo');
  step('a · FONDO › FOTO acepta video del aparato; se guarda tal cual; el encuadre lo mueve', { acepta, tam: guardado.tam, y: [y0, +y1.toFixed(3)] });

  // b · la vista: se mueve, las capas encima y sin rehacerse en cada cuadro
  await page.waitForTimeout(500);
  const e0 = await ev(() => VideoFondo.estado());
  const a = await ev(LEE), c0 = await ev(CENTRO); await page.waitForTimeout(400); const b = await ev(LEE), c1 = await ev(CENTRO);
  await page.waitForTimeout(600);
  const e1 = await ev(() => VideoFondo.estado());
  const mueve = dif(a, b), cuadros = e1.cuadros - e0.cuadros, rehechas = e1.capas - e0.capas;
  assert.ok(mueve > 2, 'con la pieza quieta, el video de fondo corre (dos lecturas distintas): ' + mueve.toFixed(2));
  assert.ok(c0[1] > 150 && c0[0] < 90 && c1[1] > 150 && c1[0] < 90, 'la forma verde queda encima del video, quieta: ' + JSON.stringify([c0, c1]));
  assert.ok(cuadros >= 18 && rehechas <= 1, 'en 1 s: el video se pinta ~30 veces y las capas no se rehacen en cada cuadro: ' + JSON.stringify({ cuadros, rehechas }));
  // PAUSA / SIGUE y SONIDO (FONDO › VIDEO)
  await tap('#rail [data-k=fondo]');
  await tap('#rail [data-k=tab-video]');
  await tap('#rail [data-k=video-pausa]');
  const p1 = await ev(() => VideoFondo.estado());
  const q0 = await ev(LEE); await page.waitForTimeout(400); const q1 = await ev(LEE);
  assert.ok(!p1.corre && p1.pausa && dif(q0, q1) < .5, 'PAUSA para el video (la pieza se queda quieta): ' + JSON.stringify({ ...p1, dif: dif(q0, q1) }));
  assert.equal(await ev(() => document.querySelector('#rail [data-k=video-pausa]').getAttribute('aria-pressed')), 'true', 'PAUSA se ve pulsada');
  await tap('#rail [data-k=video-pausa]');
  await page.waitForFunction(() => VideoFondo.estado().corre, null, { timeout: 3000 });
  await tap('#rail [data-k=video-sonido]');
  const s1 = await ev(() => VideoFondo.estado().sonido);
  await tap('#rail [data-k=video-sonido]');
  const s2 = await ev(() => VideoFondo.estado().sonido);
  assert.ok(s1 === true && s2 === false, 'SONIDO: se oye mientras se edita y se vuelve a callar: ' + JSON.stringify([s1, s2]));
  const teclasVideo = await ev(TECLAS);
  assert.deepEqual([...teclasVideo.chicas, ...teclasVideo.encima, ...teclasVideo.cortados], [], 'FONDO › VIDEO: teclas ≥ 44 y nada encimado: ' + JSON.stringify(teclasVideo));
  await tap('#soltarModo');
  step('b · la vista: el video corre bajo las capas, las capas no se rehacen por el video, PAUSA / SIGUE, SONIDO', { mueve: +mueve.toFixed(1), cuadros, rehechas });

  // e · el cuadro más largo con la CPU ×4 (quieta y arrastrando una capa sobre el video)
  const mide = async (accion) => {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await ev(() => { window.__c = []; let p = performance.now(); const f = t => { if (!window.__c) return; window.__c.push(t - p); p = t; requestAnimationFrame(f); }; requestAnimationFrame(f); });
    await accion();
    const r = await ev(() => { const c = window.__c.slice(2); window.__c = null; return { cuadros: c.length, max: +Math.max(...c).toFixed(1), sobre50: c.filter(x => x > 50).length }; });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    return r;
  };
  const quieta = await mide(() => page.waitForTimeout(2500));
  const ptos = await ev(() => { const o = state.doc.objects.find(o => o.texto === 'ABAJO'), r = art.getBoundingClientRect(); return { x: r.left + r.width * o.x, y: r.top + r.height * o.y }; });
  const arrastre = await mide(async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ptos.x, y: ptos.y, id: 1 }] });
    for (let s = 1; s <= 30; s++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: ptos.x + s * 2, y: ptos.y - s * 3, id: 1 }] }); await page.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(400);
  });
  assert.ok(quieta.sobre50 === 0 && arrastre.sobre50 === 0, 'con la CPU ×4, ningún cuadro de más de 50 ms con el video de fondo y cuatro capas (quieta y arrastrando): ' + JSON.stringify({ quieta, arrastre }));
  await ev(() => { selected = null; panel = ''; drawRail(); });
  step('e · el cuadro más largo con la CPU ×4: video de fondo y cuatro capas', { quieta, arrastre });

  // c · recargar conserva el video (el último proyecto, hace menos de 30 min)
  await page.waitForTimeout(800);
  await page.reload(); await P.listo();
  await page.waitForFunction(id => state.view === 'editor' && state.doc.fondo?.fotoId === id && state.doc.fondo.medio === 'video' && VideoFondo.estado().cuadro && VideoFondo.estado().corre, id1, { timeout: 12000 });
  await page.waitForTimeout(300);
  const r0 = await ev(LEE); await page.waitForTimeout(400); const r1 = await ev(LEE);
  assert.ok(dif(r0, r1) > 2, 'tras recargar, el proyecto abre con su video de fondo corriendo: ' + dif(r0, r1).toFixed(2));
  step('c · recargar: el proyecto vuelve con su video de fondo, corriendo');

  // d · SACAR: un doble toque, una sola grabación; el video con imagen y sonido, y el PNG
  const n0 = await ev(CUENTAS);
  await page.locator('#out').tap(); await page.locator('#out').tap();
  // (mientras se graba, la pieza a la vista es la que se graba: corre, con la forma encima)
  await page.waitForFunction(() => /SACANDO VIDEO · 1 /.test(document.getElementById('aviso').textContent), null, { timeout: 15000 });
  const g0 = await ev(LEE), gc = await ev(CENTRO); await page.waitForTimeout(300); const g1 = await ev(LEE);
  assert.ok(dif(g0, g1) > 2 && gc[1] > 150 && gc[0] < 90, 'mientras se saca, la pieza sigue a la vista y corriendo: ' + JSON.stringify({ dif: dif(g0, g1), centro: gc }));
  const vistos = await hastaAviso(P, /EN EL CARRETE/);
  const n1 = await ev(CUENTAS);
  const arch = await sacaArchivos(P, 'con');
  assert.ok(vistos.some(t => /SACANDO VIDEO · \d+ \/ 3 s/.test(t)) && vistos.some(t => /CANCELAR/.test(t)), 'SACAR enseña el avance en segundos y la tecla para cancelar: ' + vistos.join(' | '));
  assert.deepEqual({ carrete: n1.carrete - n0.carrete, juegos: n1.juegos - n0.juegos }, { carrete: 2, juegos: 1 }, 'un doble toque en SACAR saca UNA vez: el PNG y un video');
  assert.ok(arch.png && arch.video, 'al carrete van el PNG y el video: ' + JSON.stringify(arch));
  const info = probe(arch.video.p), pv = info.streams.find(s => s.codec_type === 'video'), pa = info.streams.find(s => s.codec_type === 'audio');
  assert.ok(pv && pa && Number(pv.nb_read_frames) >= 20 && pv.width === 1080, 'el video sacado lleva imagen (1080 de ancho) Y sonido: ' + JSON.stringify(info.streams));
  const vol = volumen(arch.video.p);
  assert.ok(vol > -50, 'el sonido sacado no es silencio: ' + vol + ' dB');
  assert.ok(!(await ev(() => VideoFondo.estado().grabando)), 'sin grabación viva al terminar');
  step('d · SACAR: doble toque = una grabación; video con imagen y sonido + PNG', { archivos: [arch.png.name, arch.video.name], codecs: info.streams.map(s => s.codec_type + ':' + s.codec_name), cuadros: Number(pv.nb_read_frames), dB: vol });

  // cancelar no deja nada
  const c2 = await ev(CUENTAS);
  await page.locator('#out').tap();
  await page.waitForFunction(() => !!document.getElementById('avisoCancelar'), null, { timeout: 10000 });
  await page.waitForTimeout(500);
  await tap('#avisoCancelar');
  await hastaAviso(P, /CANCELADO/, 10000);
  await page.waitForTimeout(600);
  const c3 = await ev(CUENTAS), tras = await ev(() => ({ ...VideoFondo.estado(), lienzos: document.querySelectorAll('#videoFuente video').length, exporting }));
  assert.deepEqual(c3, c2, 'cancelar no deja nada en el carrete ni en los juegos');
  assert.ok(!tras.grabando && !tras.exporting && tras.lienzos === 1 && tras.corre, 'cancelar suelta la grabación y su video; la vista sigue: ' + JSON.stringify(tras));
  step('d · cancelar no deja nada', tras);

  // un video sin sonido sale (mudo, sin error)
  await alFondo(P, V.sin);
  await page.waitForFunction(id => state.doc.fondo?.fotoId !== id && state.doc.fondo?.medio === 'video' && VideoFondo.estado().cuadro, id1, { timeout: 12000 });
  await page.locator('#out').tap();
  await hastaAviso(P, /EN EL CARRETE/);
  const mudo = await sacaArchivos(P, 'sin'), im = probe(mudo.video.p);
  assert.ok(mudo.png && im.streams.some(s => s.codec_type === 'video') && Number(im.streams.find(s => s.codec_type === 'video').nb_read_frames) >= 12, 'un video sin sonido sale sin error: ' + JSON.stringify(im.streams));
  step('d · un video sin sonido sale', { codecs: im.streams.map(s => s.codec_type + ':' + s.codec_name) });

  // un WebM de un grabador del navegador (hay grabadores que no declaran su duración: entonces se mide) sale a su duración
  const idSin = await ev(() => state.doc.fondo.fotoId);
  const webm = await ev(async () => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 400; const g = c.getContext('2d');
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm;codecs=vp8' }), trozos = [];
    rec.ondataavailable = e => trozos.push(e.data);
    let n = 0; const reloj = setInterval(() => { g.fillStyle = 'hsl(' + (n++ * 9) + ',80%,50%)'; g.fillRect(0, 0, 320, 400); }, 33);
    rec.start(); await new Promise(ok => setTimeout(ok, 2000)); rec.stop(); await new Promise(ok => rec.onstop = ok); clearInterval(reloj); c.width = 0;
    const f = new File(trozos, 'grabado.webm', { type: 'video/webm' });
    const v = document.createElement('video'); v.src = URL.createObjectURL(f); await new Promise(ok => v.onloadedmetadata = ok);
    const declarada = v.duration; URL.revokeObjectURL(v.src);
    ingest(f, 'fondo');
    return { declarada: String(declarada) };
  });
  await page.waitForFunction(id => state.doc.fondo?.fotoId !== id && state.doc.fondo?.medio === 'video' && VideoFondo.estado().fotoId === state.doc.fondo.fotoId && VideoFondo.estado().cuadro && VideoFondo.estado().dur > 0, idSin, { timeout: 15000 });
  const durWebm = await ev(() => VideoFondo.estado().dur);
  await page.locator('#out').tap();
  const avWebm = await hastaAviso(P, /EN EL CARRETE/);
  assert.ok(durWebm > 1.4 && durWebm < 2.8, 'un WebM del grabador: su duración, declarada o medida (' + webm.declarada + ' → ' + durWebm + ' s)');
  assert.ok(avWebm.some(t => /SACANDO VIDEO · \d+ \/ 2 s/.test(t)), 'y sale a su duración: ' + avWebm.join(' | '));
  step('d · un WebM del grabador del navegador sale a su duración', { declarada: webm.declarada, medida: +durWebm.toFixed(2) });

  // uno de más de 120 s: se dice al ponerlo y la salida corta a 120 s
  await alFondo(P, V.largo);
  const largo = await hastaAviso(P, /SALEN 2:00/, 12000);
  await page.waitForFunction(() => VideoFondo.estado().cuadro && VideoFondo.estado().dur > 120, null, { timeout: 12000 });
  await tap('#rail [data-k=fondo]'); await tap('#rail [data-k=tab-video]');
  const rotulo = await ev(() => document.querySelector('#rail [data-k=video-inicio]').textContent);
  const tl = await ev(TECLAS);
  await tap('#soltarModo');
  await page.locator('#out').tap();
  const corta = await hastaAviso(P, /SACANDO VIDEO · \d+ \/ 120 s/, 15000);
  await page.waitForFunction(() => !!document.getElementById('avisoCancelar'), null, { timeout: 5000 });
  await tap('#avisoCancelar');
  await hastaAviso(P, /CANCELADO/, 10000);
  assert.ok(/SALEN 2:00 DE 2:10/.test(rotulo) && tl.cortados.length === 0, 'FONDO › VIDEO dice que salen 2:00 de 2:10 (y cabe en su tecla): ' + JSON.stringify([rotulo, tl.cortados]));
  step('d · un video de 2:10: se avisa al ponerlo, su tecla lo dice y la salida corta a 120 s', { aviso: largo.find(t => /SALEN/.test(t)), rotulo, salida: corta.find(t => /120 s/.test(t)) });

  // sin espacio: aviso y la pieza como estaba (ni fondo nuevo ni archivo de más)
  const antes = await ev(async () => ({ fondo: state.doc.fondo.fotoId, fotos: (await new Promise(ok => { const r = indexedDB.open('flip-estudio2'); r.onsuccess = () => { const q = r.result.transaction('fotos').objectStore('fotos').count(); q.onsuccess = () => { ok(q.result); r.result.close(); }; }; })), pasos: previous.length }));
  await ev(() => { window.__estima = navigator.storage.estimate; navigator.storage.estimate = async () => ({ quota: 5e6, usage: 4.9e6 }); });
  await alFondo(P, V.con);
  await hastaAviso(P, /SIN ESPACIO/, 12000);
  await page.waitForTimeout(400);
  const despues = await ev(async () => ({ fondo: state.doc.fondo.fotoId, fotos: (await new Promise(ok => { const r = indexedDB.open('flip-estudio2'); r.onsuccess = () => { const q = r.result.transaction('fotos').objectStore('fotos').count(); q.onsuccess = () => { ok(q.result); r.result.close(); }; }; })), pasos: previous.length }));
  await ev(() => { navigator.storage.estimate = window.__estima; });
  assert.deepEqual(despues, antes, 'sin espacio para el video: aviso, la pieza como estaba y ningún archivo de más');
  step('d · sin espacio: aviso y nada cambia', despues);
  await P.context.close();
}

// ── f · la entrada por contrato, la miniatura, duplicar y borrar (360 × 640) ────────────────────────────────────────
async function contrato(browser, url, V, errores) {
  const P = await nueva(browser, 360, 640), { page, ev, tap } = P;
  page.on('pageerror', e => errores.push('contrato: ' + String(e.message || e).slice(0, 240)));
  await page.goto(url); await P.listo(); await P.asentada();
  const id = await ev(async s => flipProyectos.guardaFoto(new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'video/mp4' })), b64(V.con));
  await ev(id => sessionStorage.setItem('flip.estudio2.entra', JSON.stringify({ que: 'foto', fotoId: id, nombre: 'DEL TELÉFONO', medio: 'video' })), id);
  await page.reload(); await P.listo();
  await page.waitForFunction(id => state.view === 'editor' && state.doc.fondo?.fotoId === id && VideoFondo.estado().cuadro && VideoFondo.estado().corre, id, { timeout: 12000 });
  await page.waitForTimeout(1800);   // (se guarda medio segundo después; la limpieza del arranque va detrás)
  const r = await ev(async () => { const p = await flipProyectos.lee(state.id); return { id: p.id, formato: p.doc.format, fondo: p.doc.fondo, aux: p.aux?.video || null, nombre: p.nombre, titulo: document.getElementById('docTitle').textContent, llave: sessionStorage.getItem('flip.estudio2.entra'), mini: !!p.mini }; });
  assert.ok(r.formato === 1 && r.fondo.medio === 'video' && r.fondo.tipo === 'imagen' && r.aux === null && r.nombre === 'DEL TELÉFONO' && r.titulo === 'DEL TELÉFONO' && r.llave === null, 'el encargo de video: HISTORIA 9:16 (la proporción del video), con su nombre, el video de fondo y sin la anotación aux.video: ' + JSON.stringify(r));
  // la miniatura de la portada: un cuadro del video (no el papel liso)
  const mini = await ev(async pid => { const p = await flipProyectos.lee(pid); const im = await createImageBitmap(p.mini), c = document.createElement('canvas'); c.width = 40; c.height = 70; const g = c.getContext('2d'); g.drawImage(im, 0, 0, 40, 70); const d = g.getImageData(0, 0, 40, 70).data; let s = 0, s2 = 0, n = 0; for (let i = 0; i < d.length; i += 4) { const y = (d[i] + d[i + 1] + d[i + 2]) / 3; s += y; s2 += y * y; n++; } return Math.sqrt(s2 / n - (s / n) ** 2); }, r.id);
  assert.ok(mini > 20, 'la miniatura del proyecto es un cuadro del video: σ ' + mini.toFixed(1));
  assert.deepEqual(await ev(HUELLA, id), { tipo: 'video/mp4', tam: fs.statSync(V.con).size, sha: sha(V.con) }, 'el video del encargo sigue en la base, idéntico en bytes, tras la limpieza del arranque');
  await page.reload(); await P.listo();
  await page.waitForFunction(id => state.view === 'editor' && state.doc.fondo?.fotoId === id && VideoFondo.estado().cuadro, id, { timeout: 12000 });
  await page.waitForTimeout(1200);
  assert.deepEqual(await ev(HUELLA, id), { tipo: 'video/mp4', tam: fs.statSync(V.con).size, sha: sha(V.con) }, 'y tras recargar');
  step('f · el encargo de video de la app: formato, nombre, fondo, sin aux.video, miniatura con un cuadro; el archivo idéntico', { formato: r.formato, miniσ: +mini.toFixed(1) });
  // duplicar y borrar: el archivo se queda mientras un proyecto lo use
  await tap('#back');
  const mas = id => '#lista .proyecto[data-id="' + id + '"] .mas';
  await tap(mas(r.id)); await tap('#acciones [aria-label^="Duplicar"]');
  await page.waitForFunction(() => [...proyectos.values()].some(p => p.nombre === 'DEL TELÉFONO · COPIA'), null, { timeout: 5000 });
  const copia = await ev(() => [...proyectos.values()].find(p => p.nombre === 'DEL TELÉFONO · COPIA').id);
  const deCopia = await ev(async cid => (await flipProyectos.lee(cid))?.doc?.fondo, copia);
  assert.ok(copia && deCopia?.fotoId === id && deCopia.medio === 'video', 'DUPLICAR: la copia conserva el video de fondo: ' + JSON.stringify(deCopia));
  await tap(mas(r.id)); await tap('#acciones [aria-label^="Borrar"]');
  await page.waitForTimeout(500);
  await page.reload(); await P.listo(); await page.waitForTimeout(1500);
  assert.ok(await ev(HUELLA, id), 'borrado el original, la copia todavía usa el video: sigue en la base');
  // la copia abre con su video
  await tap('#lista .proyecto[data-id="' + copia + '"] .abre');
  await page.waitForFunction(id => state.view === 'editor' && state.doc.fondo?.fotoId === id && VideoFondo.estado().cuadro && VideoFondo.estado().corre, id, { timeout: 12000 });
  await tap('#back');
  await page.waitForFunction(() => VideoFondo.estado().fotoId === null, null, { timeout: 3000 });   // (al salir del proyecto, el video se suelta)
  await tap(mas(copia)); await tap('#acciones [aria-label^="Borrar"]');
  await page.waitForTimeout(500);
  await page.reload(); await P.listo(); await page.waitForTimeout(1500);
  assert.equal(await ev(HUELLA, id), null, 'borrado el último proyecto que lo usaba, la limpieza del arranque libera el video');
  step('f · duplicar conserva el video; borrar el proyecto lo libera solo con el último; salir del proyecto suelta el video');
  await P.context.close();
}

// ── g · las tomas del carrete de FLIP como fuente ──────────────────────────────────────────────────────────────────
async function carrete(browser, url, V, errores) {
  const P = await nueva(browser, 395, 821), { page, ev, tap } = P;
  page.on('pageerror', e => errores.push('carrete: ' + String(e.message || e).slice(0, 240)));
  await page.goto(url); await P.listo();
  const ids = await ev(async s => {
    const c = document.createElement('canvas'); c.width = 600; c.height = 800; const g = c.getContext('2d'); g.fillStyle = '#263fb7'; g.fillRect(0, 0, 600, 800); g.fillStyle = '#dbef81'; g.fillRect(100, 100, 400, 300);
    const foto = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .85)), mini = c.toDataURL('image/jpeg', .5);
    const v = new Blob([Uint8Array.from(atob(s), x => x.charCodeAt(0))], { type: 'video/mp4' });
    const a = await flipCarrete.add(foto, 'una-foto.jpg', mini, true), b = await flipCarrete.add(v, 'un-video.mp4', mini, true);
    return { foto: a.id, video: b.id };
  }, b64(V.con));
  await tap('#enBlanco');
  await tap('#rail [data-k=fondo]');
  page.once('filechooser', fc => fc.setFiles([]).catch(() => {}));   // (sin fotos todavía: el primer toque abre el selector; se cierra)
  await tap('#rail [data-k=tab-foto]', 600);
  if (!(await page.locator('#rail [data-k="tab-foto"][aria-selected=true]').count())) await tap('#rail [data-k=tab-foto]', 600);
  const opV = '[data-k="op-f:carrete:' + ids.video + '"]', opF = '[data-k="op-f:carrete:' + ids.foto + '"]';
  await page.waitForFunction(([a, b]) => !!document.querySelector(a) && !!document.querySelector(b), [opV, opF], { timeout: 8000 });
  // (su ficha lleva la miniatura que guardó el carrete: azul y verde claro; se pinta en los cuadros libres)
  const azules = sel => { const c = document.querySelector(sel + ' canvas'); if (!c?.width) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i + 2] > 150 && d[i] < 80; return n; };
  await page.waitForFunction(azules, opV, { timeout: 6000 }).catch(() => {});
  const pintadas = await ev(azules, opV);
  await tap(opV);
  await page.waitForFunction(() => state.doc.fondo?.medio === 'video' && VideoFondo.estado().cuadro && VideoFondo.estado().corre, null, { timeout: 12000 });
  const vid = await ev(() => state.doc.fondo.fotoId);
  assert.deepEqual(await ev(HUELLA, vid), { tipo: 'video/mp4', tam: fs.statSync(V.con).size, sha: sha(V.con) }, 'un video del carrete, de fondo: se guarda tal cual en la base de ESTUDIO');
  assert.ok(pintadas > 20, 'su ficha lleva la miniatura del carrete: ' + pintadas);
  // la foto del carrete de fondo: el video se suelta
  await tap(opF);
  await page.waitForFunction(() => state.doc.fondo?.tipo === 'imagen' && !state.doc.fondo.medio && !!Dibujo.imagen(state.doc.fondo.fotoId), null, { timeout: 10000 });
  await page.waitForFunction(() => VideoFondo.estado().fotoId === null, null, { timeout: 3000 });
  // de vuelta el video y SIN FONDO: también se suelta
  await tap(opV);
  await page.waitForFunction(() => state.doc.fondo?.medio === 'video' && VideoFondo.estado().corre, null, { timeout: 12000 });
  await tap('#rail [data-k=tab-original]'); await tap('#rail [data-k="op-orig"]');
  await page.waitForFunction(() => !state.doc.fondo && VideoFondo.estado().fotoId === null && !document.querySelector('#videoFuente video'), null, { timeout: 3000 });
  // otra vez el video de fondo, y a la hoja de FOTO (una capa): ni las tomas de video del carrete ni el video del fondo
  await tap('#rail [data-k=tab-foto]');
  await tap(opV);
  await page.waitForFunction(() => state.doc.fondo?.medio === 'video' && VideoFondo.estado().corre, null, { timeout: 12000 });
  await tap('#soltarModo');
  await tap('#rail [data-k=foto]');
  await page.waitForFunction(() => [...document.querySelectorAll('.bj-hoja h3')].some(h => h.textContent === 'DEL CARRETE') && !!document.querySelector('.bj-hoja [aria-label="FOTO 1"]'), null, { timeout: 8000 });
  const fila = await ev(() => { const h = [...document.querySelectorAll('.bj-hoja h3')].find(h => h.textContent === 'DEL CARRETE'); return [...h.nextElementSibling.querySelectorAll('button')].map(b => b.getAttribute('aria-label')); });
  const hoja = await ev(() => ({ filas: [...document.querySelectorAll('.bj-hoja h3')].map(h => h.textContent), elegir: [...document.querySelector('.bj-hoja .bj-fila').querySelectorAll('button')].map(b => b.dataset.k || b.getAttribute('aria-label')) }));
  assert.deepEqual(fila, ['FOTO 1'], 'en FOTO, la fila DEL CARRETE trae solo sus fotos (un video no es una capa de foto)');
  assert.ok(!hoja.filas.includes('FOTOS DEL PROYECTO') && hoja.elegir.join() === 'elegir-foto', 'en FOTO, el video del fondo no se ofrece como foto de la pieza (ni recortes de él): ' + JSON.stringify(hoja));
  await tap('.bj-hoja [aria-label="FOTO 1"]');
  await page.waitForFunction(() => object()?.tipo === 'recorte', null, { timeout: 8000 });
  step('g · el carrete de FLIP como fuente: fotos y videos en FONDO › FOTO, solo fotos en FOTO; quitar el fondo suelta el video', { fila, miniatura: pintadas });
  await P.context.close();
}

// ── h · las cuatro pieles × temas, a 395 × 821 y 360 × 640: FONDO › VIDEO y el aviso de SACAR ──────────────────────
async function pieles(browser, url, V, errores) {
  const filas = [];
  for (const [w, h] of [[395, 821], [360, 640]]) for (const piel of PIELES) {
    const P = await nueva(browser, w, h, piel), { page, ev, tap } = P, tam = w + '×' + h + ' ' + piel.join('/');
    page.on('pageerror', e => errores.push('pieles ' + tam + ': ' + String(e.message || e).slice(0, 240)));
    await page.goto(url); await P.listo(); await P.asentada();
    const id = await ev(async s => flipProyectos.guardaFoto(new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'video/mp4' })), b64(V.con));
    await ev(id => sessionStorage.setItem('flip.estudio2.entra', JSON.stringify({ que: 'foto', fotoId: id, nombre: 'PIEL', medio: 'video' })), id);
    await page.reload(); await P.listo();
    await page.waitForFunction(() => VideoFondo.estado().cuadro, null, { timeout: 20000 }).catch(async () => {
      throw new Error(tam + ' · el video de fondo no llegó: ' + JSON.stringify(await ev(() => ({ vista: state.view, fondo: state.doc?.fondo || null, video: VideoFondo.estado(), aviso: document.getElementById('aviso').textContent, estado: document.getElementById('status').textContent, elementos: [...document.querySelectorAll('#videoFuente video')].map(v => [v.readyState, v.error?.code || 0, v.paused]) }))));
    });
    await tap('#rail [data-k=fondo]'); await tap('#rail [data-k=tab-video]');
    const t1 = await ev(TECLAS), l1 = await ev(LATERAL);
    await tap('#soltarModo');
    await page.locator('#out').tap();
    await page.waitForFunction(() => !!document.getElementById('avisoCancelar'), null, { timeout: 10000 });
    const t2 = await ev(TECLAS), l2 = await ev(LATERAL);
    await tap('#avisoCancelar');
    await hastaAviso(P, /CANCELADO/, 10000);
    const mal = [...t1.chicas, ...t1.encima, ...t1.cortados, ...l1, ...t2.chicas, ...t2.encima, ...t2.cortados, ...l2];
    assert.deepEqual(mal, [], tam + ' · FONDO › VIDEO y el aviso de SACAR con CANCELAR: teclas ≥ 44, nada encimado ni cortado, sin desplazamiento lateral');
    assert.ok(!t1.ancho && !t2.ancho, tam + ' · la página no se corre de lado');
    filas.push(tam + ': ' + t1.n + '/' + t2.n + ' teclas');
    await P.context.close();
  }
  step('h · pieles × temas a 395 y 360: FONDO › VIDEO y SACAR con CANCELAR, sin encimados ni teclas chicas', filas);
}

(async () => {
  const V = hazVideos();
  const srv = await sirveRaiz();
  const url = srv.url + '/docs/estudio2/';
  const browser = await launch();
  // FLIP_ESTILO=sobrio|confeti|clasico mide ese estilo; sin él, el de fábrica
  if (process.env.FLIP_ESTILO) { const nuevo = browser.newContext.bind(browser); browser.newContext = async o => { const c = await nuevo(o); await c.addInitScript(e => { try { localStorage.setItem('flip.estilo', e); } catch (_) {} }, process.env.FLIP_ESTILO); return c; }; }
  const errores = [];
  try {
    await aparato(browser, url, V, errores);
    await contrato(browser, url, V, errores);
    await carrete(browser, url, V, errores);
    await pieles(browser, url, V, errores);
    assert.deepEqual(errores, [], 'sin errores de página: ' + errores.join(' | '));
    console.log('PASS · ESTUDIO fondo de video');
  } finally {
    await browser.close();
    await srv.cierra();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
