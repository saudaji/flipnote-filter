// ESTUDIO único (estudio-uno): las entradas de la app a ESTUDIO, que es su propia página (docs/estudio2/), y lo que no
// se pierde por el camino.
//   1 · lo que entra a ESTUDIO llega por el contrato: la app guarda la foto o el video tal cual en las fotos de
//       ESTUDIO (IndexedDB flip-estudio2 › fotos), deja en sessionStorage 'flip.estudio2.entra' el encargo de un solo
//       uso con su forma y abre estudio2/:
//         · portada sin cámara, «FOTO O VIDEO»: una foto → {que:'foto', fotoId, nombre}; un video → además medio:'video'
//         · puerta de cámara bloqueada, «USAR UN ARCHIVO»: igual (aquí, con un video), sin volver a pedir la cámara
//         · ESCÁNER › EDITAR: una PÁGINA → {que:'foto'} (la página tal cual); una textura repetida → {que:'textura', id}
//         · PRINT › DISEÑAR: {que:'estampilla', design} con la estampilla de fábrica de esa variante
//   2 · una sesión vieja guardada en FUSIÓN, CAPAS o ESTAMPILLAS, y un 'flip.modo.estudio' = 'fusion', vuelven a la
//       cámara sin errores;
//   3 · al volver de ESTUDIO con 'flip.camara.entra' = {que:'print-tuya'}: la llave se borra y la cámara queda en
//       PRINT · TUYA, pintando el diseño de flip.estampillas.camara;
//   4 · un documento de CAPAS guardado (texto, dibujo, etiqueta y filtro sobre una foto) queda intacto, byte a byte
//       —flipSettings.editPipeline, flip.trazo y flip-estudio › fuente—, tras entrar a la app (volviendo de una sesión
//       en CAPAS), usarla y salir.
//   FLIP_URL=http://127.0.0.1:8760 node tests/estudio-entrada.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, openFlip, openModule, entraCapas, URL } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'flip-estudio-entrada-'));
const SCENE = { scene: 'roomLit', w: 1280, h: 720, fps: 30 };

// La página de ESTUDIO lee y borra el encargo al arrancar (y limpia las fotos que ningún proyecto usa): aquí estudio2/
// se sirve con un doble mudo, del mismo origen, para mirar lo que dejó la app tal cual. Que la página de verdad abre
// desde MODOS y desde la guía lo prueban tests/modes.cjs y tests/guia.cjs.
const anota = ctx => ctx.route(/\/estudio2\/$/, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><title>ESTUDIO (doble de prueba)</title>' }));
// Cuenta las veces que la página pide video (la cámara) y la niega (encima de la cámara de escena, ya cargada).
const niega = page => page.evaluate(() => {
  window.__camPedida = 0;
  const md = navigator.mediaDevices, real = md.getUserMedia.bind(md);
  window.__camKeep = md;
  md.getUserMedia = c => { if (c && c.video) { window.__camPedida++; return Promise.reject(new DOMException('Permission denied', 'NotAllowedError')); } return real(c); };
});
// Ya en estudio2/: el encargo que dejó la app y la foto (o el video) que guardó.
async function llegada(page) {
  await page.waitForURL(/\/estudio2\/$/, { timeout: 15000 });
  await page.waitForLoadState('load');
  return page.evaluate(async () => {
    const entra = JSON.parse(sessionStorage.getItem('flip.estudio2.entra') || 'null');
    let foto = null;
    if (entra && entra.fotoId) foto = await new Promise(ok => {
      const r = indexedDB.open('flip-estudio2');
      r.onsuccess = () => { const db = r.result; try { const q = db.transaction('fotos').objectStore('fotos').get(entra.fotoId); q.onsuccess = () => { db.close(); const b = q.result && q.result.blob; ok(b ? { size: b.size, type: b.type } : null); }; q.onerror = () => { db.close(); ok(null); }; } catch (_) { db.close(); ok(null); } };
      r.onerror = () => ok(null);
    });
    sessionStorage.removeItem('flip.estudio2.entra');
    return { ruta: location.pathname.replace(/^.*\/(estudio2\/)$/, '$1'), entra, foto };
  });
}
// Una foto (PNG) y un video chico (WebM de 1 s, grabado aquí de un lienzo) para los selectores.
async function archivos(page) {
  const datos = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 480;
    const g = c.getContext('2d'), grad = g.createLinearGradient(0, 0, 320, 480);
    grad.addColorStop(0, '#20304a'); grad.addColorStop(1, '#e0a040'); g.fillStyle = grad; g.fillRect(0, 0, 320, 480);
    const png = await new Promise(ok => c.toBlob(ok, 'image/png'));
    const rec = new MediaRecorder(c.captureStream(24), { mimeType: 'video/webm' }), trozos = [];
    rec.ondataavailable = e => e.data.size && trozos.push(e.data);
    const fin = new Promise(ok => { rec.onstop = ok; });
    rec.start(100);
    for (let i = 0; i < 24; i++) { g.fillStyle = 'hsl(' + i * 15 + ',70%,50%)'; g.fillRect(40 + i * 8, 200, 60, 60); await new Promise(r => setTimeout(r, 42)); }
    rec.stop(); await fin;
    const webm = new Blob(trozos, { type: 'video/webm' });
    const b64 = async b => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
    return { png: await b64(png), webm: await b64(webm) };
  });
  const foto = path.join(out, 'PLAYA AZUL.png'), video = path.join(out, 'paseo.webm');
  fs.writeFileSync(foto, Buffer.from(datos.png, 'base64'));
  fs.writeFileSync(video, Buffer.from(datos.webm, 'base64'));
  return { foto, video, fotoBytes: fs.statSync(foto).size, videoBytes: fs.statSync(video).size };
}

async function puertasSinCamara(browser) {
  const res = {};
  let files;
  for (const caso of ['portada-foto', 'portada-video', 'puerta-video']) {
    const { context, page, errors } = await openFlip(browser, { boot: false, sceneCamera: SCENE, context: { serviceWorkers: 'block' }, setupContext: anota });
    if (!files) files = await archivos(page);
    await niega(page);
    const [file, ruta] = caso === 'portada-video' ? [files.video, 'portada'] : caso === 'portada-foto' ? [files.foto, 'portada'] : [files.video, 'puerta'];
    let chooser, antes;
    if (ruta === 'portada') {
      // (la portada sin cámara: se toca flip, se niega, y salen MÚSICA, FOTO O VIDEO y FLIP STAGE)
      await page.locator('#btnSplashOriginal').click();
      await page.locator('#entradaAlternas').waitFor();
      assert.equal((await page.locator('#btnSplashArchivo').textContent()).trim(), 'FOTO O VIDEO');
      antes = await page.evaluate(() => window.__camPedida);
      [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.locator('#btnSplashArchivo').click()]);
    } else {
      // (la puerta de cámara: se niega en la portada, se entra por MÚSICA y se vuelve a CÁMARA)
      await page.locator('#btnSplashOriginal').click();
      await page.locator('#entradaAlternas').waitFor();
      await page.locator('#btnSplashSono').click();
      await openModule(page, 'cam');
      await page.waitForFunction(() => !document.getElementById('cameraGate').hidden, null, { timeout: 8000 });
      antes = await page.evaluate(() => window.__camPedida);
      [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.locator('#btnCameraGateFile').click()]);
    }
    const pedidas = await page.evaluate(() => window.__camPedida);
    assert.equal(await chooser.element().getAttribute('accept'), 'image/*,video/*', caso + ': el selector pide una foto o un video');
    await chooser.setFiles(file);
    const l = await llegada(page);
    const video = file === files.video;
    assert.equal(l.ruta, 'estudio2/', caso + ': abre ESTUDIO');
    assert.ok(l.entra && l.entra.que === 'foto' && typeof l.entra.fotoId === 'string' && l.entra.fotoId.length > 1, caso + ': el encargo es una foto: ' + JSON.stringify(l.entra));
    assert.deepEqual(Object.keys(l.entra).sort(), video ? ['fotoId', 'medio', 'nombre', 'que'] : ['fotoId', 'nombre', 'que'], caso + ': con la forma del contrato');
    assert.equal(l.entra.nombre, video ? 'paseo' : 'PLAYA AZUL', caso + ': con el nombre del archivo');
    if (video) assert.equal(l.entra.medio, 'video', caso + ': un video lo dice');
    assert.deepEqual(l.foto, video ? { size: files.videoBytes, type: 'video/webm' } : { size: files.fotoBytes, type: 'image/png' }, caso + ': el archivo se guardó tal cual en las fotos de ESTUDIO');
    assert.ok(antes >= 1 && pedidas === antes, caso + ': elegir el archivo no vuelve a pedir la cámara (' + antes + ' → ' + pedidas + ')');
    assert.deepEqual(errors, [], caso + ': sin errores');
    res[caso] = { entra: l.entra.que + (l.entra.medio ? '·' + l.entra.medio : ''), guardado: l.foto };
    await context.close();
  }
  step('sin cámara: FOTO O VIDEO y USAR UN ARCHIVO llevan la foto o el video a ESTUDIO por el contrato', res);
}

async function escanerYPrint(browser) {
  const { context, page, errors } = await openFlip(browser, { sceneCamera: SCENE, context: { serviceWorkers: 'block' }, setupContext: anota });
  // ESCÁNER › EDITAR: una PÁGINA (va como foto, tal cual) y una textura repetida (va por su id)
  const ids = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 600; c.height = 800; const g = c.getContext('2d');
    g.fillStyle = '#efe6d2'; g.fillRect(0, 0, 600, 800); g.fillStyle = '#20304a'; g.fillRect(60, 80, 480, 40); g.fillRect(60, 160, 360, 20);
    const pagina = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.9));
    g.fillStyle = '#7a5a3a'; for (let i = 0; i < 40; i++) g.fillRect((i * 97) % 600, (i * 53) % 800, 30, 30);
    const tela = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.9));
    return { pagina: await flipTexturas.add({ blob: pagina, continua: false, nombre: 'CARTA' }), paginaBytes: pagina.size, tela: await flipTexturas.add({ blob: tela, continua: true, nombre: 'TELA' }) };
  });
  await page.evaluate(id => { flipTexturas.editar(id, { origen: 'galeria' }); }, ids.pagina);   // (sin esperar: la página se va)
  const pag = await llegada(page);
  assert.deepEqual([pag.ruta, pag.entra.que, pag.entra.nombre, typeof pag.entra.fotoId], ['estudio2/', 'foto', 'CARTA', 'string'], 'EDITAR una PÁGINA: ' + JSON.stringify(pag.entra));
  assert.deepEqual(pag.foto, { size: ids.paginaBytes, type: 'image/jpeg' }, 'la página va tal cual a las fotos de ESTUDIO');
  await page.goto(URL);
  await page.locator('#btnSplashOriginal').click();
  await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
  await page.evaluate(id => { flipTexturas.editar(id, { origen: 'tira' }); }, ids.tela);
  const tex = await llegada(page);
  assert.deepEqual(tex.entra, { que: 'textura', id: ids.tela }, 'EDITAR una textura repetida: va por su id');
  step('ESCÁNER › EDITAR: la página como foto, la textura por su id', { pagina: pag.entra.que, textura: tex.entra });
  // PRINT › DISEÑAR (la CREMA de fábrica)
  await page.goto(URL);
  await page.locator('#btnSplashOriginal').click();
  await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
  await page.evaluate(() => _setCamFamily('PRENSA', 'ENGR'));
  await page.waitForFunction(() => !_flipPendingCamera('PRENSA') && window.flipLab, null, { timeout: 15000 });
  await page.locator('#stampLab').dispatchEvent('click');
  const dis = await llegada(page);
  const d = dis.entra && dis.entra.design;
  assert.equal(dis.entra.que, 'estampilla');
  assert.deepEqual(Object.keys(dis.entra).sort(), ['design', 'que'], 'con la forma del contrato');
  assert.ok(d && d.pliego === '1' && d.sel === 0 && Array.isArray(d.stamps) && d.stamps.length === 1, 'un pliego de una: ' + JSON.stringify(d && { pliego: d.pliego, sel: d.sel, n: d.stamps && d.stamps.length }));
  assert.deepEqual([d.stamps[0].plantilla, d.stamps[0].papel, d.stamps[0].impresion], ['DIAGONAL', 'CREMA', 'TINTAS'], 'la CREMA de fábrica, con los parámetros de ETIQUETA');
  assert.deepEqual(errors, [], 'sin errores');
  step('PRINT › DISEÑAR: la estampilla de la variante, a ESTUDIO', { plantilla: d.stamps[0].plantilla, papel: d.stamps[0].papel });
  await context.close();
}

// Escribe una instantánea de sesión a mano y recarga (la página que se va ya no la reescribe).
async function recargaCon(page, valor) {
  await page.evaluate(v => {
    const pon = () => localStorage.setItem('flip.sesion', JSON.stringify(v));
    addEventListener('pagehide', e => { e.stopImmediatePropagation(); pon(); }, true);
    document.addEventListener('visibilitychange', e => { e.stopImmediatePropagation(); pon(); }, true);
    pon();
  }, valor);
  await page.reload();
  await page.waitForFunction(() => window.flipSesion, null, { timeout: 15000 });
  await page.waitForTimeout(900);
}

async function sesionesViejas(browser) {
  const { context, page, errors } = await openFlip(browser, { sceneCamera: SCENE, context: { serviceWorkers: 'block' }, setupContext: ctx => ctx.addInitScript(() => { window.__flipSesionPrueba = true; }) });
  const vistas = {};
  for (const modulo of ['fusion', 'edit', 'estampillas']) {
    await page.evaluate(m => { localStorage.setItem('flip.modo.estudio', m === 'estampillas' ? 'fusion' : m); localStorage.setItem('flip.modo.estampillas', 'estampillas'); }, modulo);
    await recargaCon(page, { v: 1, t: Date.now() - 5000, modulo, familia: 'DSI', variante: 'STD', lado: 'environment' });
    await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
    const e = await page.evaluate(() => ({ portada: !document.getElementById('splash').classList.contains('hidden'), modulo: flipShell.module(), tab: activeTab }));
    assert.deepEqual(e, { portada: false, modulo: 'cam', tab: 'cam' }, modulo + ': la sesión vuelve a la cámara');
    await page.locator('#shellModule').click();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#shellLauncher .launcher-card').count(), 4, modulo + ': MODOS abre con sus cuatro tarjetas');
    await page.locator('#launcherClose').click();
    vistas[modulo] = e.modulo;
  }
  assert.deepEqual(errors, [], 'sin errores');
  step('sesiones viejas en FUSIÓN, CAPAS y ESTAMPILLAS vuelven a la cámara', vistas);
  await context.close();
}

async function printTuya(browser) {
  const { context, page, errors } = await openFlip(browser, { sceneCamera: SCENE, context: { serviceWorkers: 'block' } });
  await page.evaluate(() => {
    const stamps = ['SOL', 'PRISMA'].map((plantilla, i) => ({ ...flipEtiqueta.defaults(), plantilla, nombre: 'DE ESTUDIO ' + i, seed: 40 + i }));
    localStorage.setItem('flip.estampillas.camara', JSON.stringify({ pliego: '2', sel: 0, stamps }));
    sessionStorage.setItem('flip.camara.entra', JSON.stringify({ que: 'print-tuya' }));
  });
  await page.reload();
  await page.waitForFunction(() => window.flipSesion, null, { timeout: 15000 });
  const antes = await page.evaluate(() => ({ llave: sessionStorage.getItem('flip.camara.entra'), camara: camFamily + '·' + camVariant }));
  if (!(await page.evaluate(() => document.getElementById('splash').classList.contains('hidden')))) await page.locator('#btnSplashOriginal').click();
  await page.waitForFunction(() => vid.videoWidth > 0 && window.flipLab && window.flipEstampilla && flipEstampilla.state().via === 'tuya', null, { timeout: 20000 });
  const despues = await page.evaluate(() => ({ modulo: flipShell.module(), camara: camFamily + '·' + camVariant, via: flipEstampilla.state().via, guardada: JSON.parse(localStorage.getItem('flipSettings') || '{}').camFamily }));
  assert.deepEqual(antes, { llave: null, camara: 'PRENSA·MIA' }, 'la llave se borra y la cámara queda en PRINT · TUYA');
  assert.deepEqual([despues.modulo, despues.camara, despues.via], ['cam', 'PRENSA·MIA', 'tuya'], 'y TUYA pinta el diseño: ' + JSON.stringify(despues));
  assert.deepEqual(errors, [], 'sin errores');
  step('de ESTUDIO con print-tuya: la cámara en PRINT · TUYA', despues);
  await context.close();
}

// Lo que CAPAS guardó, tal cual: su documento dentro de flipSettings, sus dibujos y su fuente (foto) en IndexedDB.
const capasGuardado = page => page.evaluate(async () => {
  const fuente = await new Promise(ok => {
    const r = indexedDB.open('flip-estudio');
    r.onupgradeneeded = () => { r.transaction.abort(); ok(null); };
    r.onsuccess = () => { const db = r.result; try { const q = db.transaction('fuente').objectStore('fuente').get('ultima'); q.onsuccess = async () => { db.close(); const v = q.result; if (!v) return ok(null); const b = v.blob || (v.bytes && new Blob([v.bytes])); const h = b ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))).map(x => x.toString(16).padStart(2, '0')).join('') : ''; ok({ ...Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'blob' && k !== 'bytes')), sha: h, bytes: b ? b.size : 0 }); }; q.onerror = () => { db.close(); ok(null); }; } catch (_) { db.close(); ok(null); } };
    r.onerror = () => ok(null);
  });
  return { pipe: JSON.stringify(JSON.parse(localStorage.getItem('flipSettings') || '{}').editPipeline), trazo: localStorage.getItem('flip.trazo'), fuente: JSON.stringify(fuente) };
});

async function capasIntacto(browser) {
  const sesion = ctx => ctx.addInitScript(() => { window.__flipSesionPrueba = true; });
  const { context, page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: SCENE, context: { serviceWorkers: 'block' }, setupContext: sesion });
  // El documento, hecho con el motor de CAPAS (el mismo de la v166): una foto de fuente, un FILTRO, una ETIQUETA,
  // un TEXTO y un DIBUJO con su trazo.
  await entraCapas(page);
  await page.waitForFunction(() => window.flipEstudio && window.flipTrazo && activeTab === 'edit', null, { timeout: 15000 });
  // (la foto entra como la elige una persona: por el selector de fuente de CAPAS, que la guarda en flip-estudio › fuente)
  const jpg = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const g = c.getContext('2d');
    g.fillStyle = '#3a6a8a'; g.fillRect(0, 0, 900, 1200); g.fillStyle = '#f0d080'; g.beginPath(); g.arc(450, 500, 220, 0, 7); g.fill();
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  });
  const fotoCapas = path.join(out, 'capas-v166.jpg');
  fs.writeFileSync(fotoCapas, Buffer.from(jpg, 'base64'));
  await page.setInputFiles('#editFileInput', fotoCapas);
  await page.waitForFunction(() => editSource.type === 'photo' && _editPhotoImg, null, { timeout: 15000 });
  await page.evaluate(() => {
    editSteps.push({ engine: 'cam', on: true, family: 'FILM', variant: 'RETRATO400' });
    editSteps.push({ engine: 'etiqueta', on: true, params: flipEtiqueta.clamp({ ...flipEtiqueta.defaults(), nombre: 'CAPAS v166' }) });
    window._editRefresh();
    flipEstudio.addTexto('NADA SE PIERDE');
    document.getElementById('btnEditAddTrazo').click();
    const tz = editSteps.filter(s => s.engine === 'trazo').at(-1);
    flipTrazo.add(tz.params.id, { b: 'neon', c: 3, z: 3, p: [-0.42, 0.76, -0.3, 0.8, -0.18, 0.76] });
    window._editTrazoRefresh();
  });
  await page.waitForTimeout(900);
  await page.evaluate(() => { flipTrazo.saveNow(); saveSettings(); });
  await page.waitForTimeout(600);
  // (lo guardado tal como queda en un aparato que ya volvió a abrir la app: al cargar, CAPAS ordena los parámetros de
  //  cada capa —el dibujo pasa de {fondo, id} a {id, fondo}, index.html loadSettings— y así lo vuelve a guardar)
  await page.evaluate(() => flipShell.goModule('cam'));
  await page.reload();
  await page.waitForFunction(() => window.flipSesion && typeof saveSettings === 'function', null, { timeout: 15000 });
  await page.evaluate(() => saveSettings());
  await page.waitForTimeout(400);
  const antes = await capasGuardado(page);
  const motores = await page.evaluate(() => editSteps.map(s => s.engine));
  assert.ok(['cam', 'etiqueta', 'texto', 'trazo'].every(m => motores.includes(m)) && JSON.parse(antes.pipe).source.type === 'photo' && /NADA SE PIERDE/.test(antes.pipe) && JSON.parse(antes.trazo || '{}').layers && (JSON.parse(antes.fuente) || {}).bytes > 1000, 'el documento sembrado: ' + JSON.stringify({ motores, fuente: JSON.parse(antes.fuente) }));
  // Vuelve a la app desde una sesión que se quedó en CAPAS y la usa: MODOS, SONO, PRINT · TUYA, una foto, el carrete…
  await recargaCon(page, { v: 1, t: Date.now() - 4000, modulo: 'edit', familia: 'DSI', variante: 'STD', lado: 'environment' });
  await page.waitForFunction(() => vid.videoWidth > 0 && flipShell.module() === 'cam', null, { timeout: 15000 });
  await page.evaluate(() => window._flipAllLoaded && window._flipAllLoaded());
  await page.locator('#shellModule').click();
  await page.waitForTimeout(300);
  await page.locator('#launcherClose').click();
  await openModule(page, 'sono');
  await page.waitForTimeout(600);
  await openModule(page, 'cam');
  await page.evaluate(() => _setCamFamily('PRENSA', 'MIA'));
  await page.waitForFunction(() => !_flipPendingCamera('PRENSA'), null, { timeout: 15000 });
  await page.waitForTimeout(500);
  await page.locator('#deckShutter').click();
  await page.waitForFunction(() => document.querySelector('#deckGallery').classList.contains('has-shot'), null, { timeout: 15000 });
  await page.locator('#deckGallery').click();
  await page.waitForTimeout(500);
  await page.locator('#viewerClose').click();
  await page.evaluate(() => _setCamFamily('DSI', 'STD'));
  await page.waitForTimeout(800);
  // y sale (al ocultarse y al irse se guarda todo lo que se guarda)
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); });
  const nueva = await context.newPage();
  await page.close();
  await nueva.goto(URL);
  await nueva.waitForFunction(() => window.flipSesion, null, { timeout: 15000 });
  await nueva.waitForTimeout(1500);
  const despues = await capasGuardado(nueva);
  for (const k of ['pipe', 'trazo', 'fuente']) assert.equal(despues[k], antes[k], k + ': el documento de CAPAS queda intacto, byte a byte');
  assert.deepEqual(errors, [], 'sin errores');
  step('el documento de CAPAS queda intacto tras entrar, usar la app y salir', { pipe: antes.pipe.length + ' B', trazo: antes.trazo.length + ' B', fuente: JSON.parse(antes.fuente).bytes + ' B' });
  await context.close();
}

(async () => {
  const browser = await launch();
  try {
    await puertasSinCamara(browser);
    await escanerYPrint(browser);
    await sesionesViejas(browser);
    await printTuya(browser);
    await capasIntacto(browser);
    console.log('ESTUDIO-ENTRADA PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
