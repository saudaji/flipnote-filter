// ESTUDIO al tacto (docs/estudio-tacto.js): las tareas de una persona, con punteros de verdad, contando toques.
// Teléfono (Pixel emulado, toque; con FLIP_ENGINE=webkit, el iPhone de Playwright) y computadora (1280 × 800, ratón):
//   (a) poner una foto y encima un dibujo — en el teléfono se dibuja a pantalla completa
//   (b) añadir una etiqueta, cambiarle el texto (dos toques, ahí mismo) y moverla (arrastrar; pellizcar o la esquina)
//   (c) meter la cámara dentro de una ventana (tarjeta VENTANA)
//   (d) reordenar (arrastrar su miniatura), apagar y quitar capas
//   (e) deshacer el error (DESHACER global; también devuelve una capa TRAZO con sus trazos) y rehacer
//   (f) sacar la foto y un video (las vías de siempre)
//   (g) volver «al día siguiente» (recargar) y encontrarlo todo: la pila, los trazos, el sitio de la etiqueta y la foto
// Además: el lienzo grande (también al dibujar), pocas teclas a la vista, y en la computadora rueda, flechas,
// Ctrl+D, Supr y Ctrl+Z. En Chromium los dedos son toques reales (CDP: un dedo y dos); en WebKit, el ratón.
//   FLIP_URL=http://127.0.0.1:8760 node tests/estudio-tacto.cjs [carpeta]      (FLIP_ENGINE=webkit para Safari)
//   ESTUDIO_TACTO_EVIDENCIA=<carpeta> guarda capturas chicas de cada tarea y los toques en toques.json.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip, openModule, probe, ENGINE } = require('./lib/harness.cjs');

const out = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flip-estudio-tacto-')));
fs.mkdirSync(out, { recursive: true });
const evid = process.env.ESTUDIO_TACTO_EVIDENCIA ? path.resolve(process.env.ESTUDIO_TACTO_EVIDENCIA) : '';
if (evid) fs.mkdirSync(evid, { recursive: true });
const CHROME = ENGINE === 'chromium';
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const toques = {};

// Una foto vertical de teléfono (3:4) con una marca clara en el centro.
const FOTO = path.join(out, 'foto-3x4.jpg');
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1200x1600', '-frames:v', '1', '-q:v', '4', FOTO]);

function kit(page, desk) {
  let cdp = null, n = 0, shotN = 0;
  const K = {
    n: 0, log: [],
    reset() { K.n = 0; K.log = []; },
    count(what) { K.n++; K.log.push(what); },
    async box(sel) { const b = await page.locator(sel).first().boundingBox(); assert.ok(b, 'existe ' + sel); return b; },
    async visible(sel) { return page.locator(sel).first().isVisible(); },
    async tapAt(x, y, what) {
      K.count(what);
      if (desk) await page.mouse.click(x, y);
      else if (CHROME) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
      await page.waitForTimeout(260);
    },
    // Tocar una tecla: tiene que estar a la vista (lo que se ve es lo que se toca).
    async tap(sel, what) {
      assert.ok(await K.visible(sel), 'a la vista para tocarla: ' + sel);
      const b = await K.box(sel);
      await K.tapAt(b.x + b.width / 2, b.y + b.height / 2, what || sel);
    },
    async doubleTapAt(x, y, what) {
      K.count(what); K.count(what);
      if (desk || !CHROME) { await page.mouse.click(x, y); await page.waitForTimeout(90); await page.mouse.click(x, y); }
      else { await page.touchscreen.tap(x, y); await page.waitForTimeout(90); await page.touchscreen.tap(x, y); }
      await page.waitForTimeout(300);
    },
    // Un dedo (o el ratón) que arrastra por puntos de pantalla.
    async drag(pts, what) {
      K.count(what);
      if (CHROME && !desk) {
        cdp = cdp || await page.context().newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1], id: 1 }] });
        for (let i = 1; i < pts.length; i++) {
          const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
          for (let s = 1; s <= 4; s++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: ax + (bx - ax) * s / 4, y: ay + (by - ay) * s / 4, id: 1 }] }); await page.waitForTimeout(12); }
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await page.mouse.move(pts[0][0], pts[0][1]); await page.mouse.down();
        for (const p of pts.slice(1)) await page.mouse.move(p[0], p[1], { steps: 4 });
        await page.mouse.up();
      }
      await page.waitForTimeout(250);
    },
    // Dos dedos: de (a0, b0) a (a1, b1), en pasos.
    async pinch(a0, b0, a1, b1, what) {
      K.count(what);
      cdp = cdp || await page.context().newCDPSession(page);
      const pt = (p, id) => ({ x: p[0], y: p[1], id });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(a0, 1)] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(a0, 1), pt(b0, 2)] });
      for (let s = 1; s <= 8; s++) {
        const f = s / 8, a = [a0[0] + (a1[0] - a0[0]) * f, a0[1] + (a1[1] - a0[1]) * f], b = [b0[0] + (b1[0] - b0[0]) * f, b0[1] + (b1[1] - b0[1]) * f];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pt(a, 1), pt(b, 2)] });
        await page.waitForTimeout(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(250);
    },
    async canvasPt(fx, fy) { const b = await K.box('#editCanvas'); return [b.x + fx * b.width, b.y + fy * b.height]; },
    estado: () => page.evaluate(() => flipEstudio.estado()),
    pila: () => page.evaluate(() => editSteps.map(s => s.engine + (s.on ? '' : '·off'))),
    lienzo: () => page.evaluate(() => { const r = editCanvas.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), vw: innerWidth, vh: innerHeight, share: +(r.width * r.height / (innerWidth * innerHeight)).toFixed(3) }; }),
    // Teclas visibles en lo de ESTUDIO (lienzo, hoja o consola, tira): sin contar el pupitre ni la barra de arriba.
    teclas: () => page.evaluate(() => [...document.querySelectorAll('#editArea button, #editHUD button, #estudioTira button')].filter(b => { const r = b.getBoundingClientRect(); const s = getComputedStyle(b); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && r.bottom > 0 && r.top < innerHeight; }).length),
    // Dónde queda en pantalla un punto de la estampilla (fracciones de la estampilla, con su sitio y su giro).
    etqPt: (fx, fy) => page.evaluate(([fx, fy]) => {
      const st = editSteps.find(s => s.engine === 'etiqueta'), c = editCanvas, r = c.getBoundingClientRect(), k = r.width / c.width;
      const R = flipEtiqueta.geometry(c.width, c.height, st.params.formato), xf = st.xf || { x: 0, y: 0, s: 1, r: 0 };
      const lx = (fx - 0.5) * R.w * xf.s, ly = (fy - 0.5) * R.h * xf.s, cs = Math.cos(xf.r), sn = Math.sin(xf.r);
      const cx = R.x + R.w / 2 + xf.x * c.width, cy = R.y + R.h / 2 + xf.y * c.height;
      return [r.left + (cx + lx * cs - ly * sn) * k, r.top + (cy + lx * sn + ly * cs) * k];
    }, [fx, fy]),
    nombrePt: () => page.evaluate(() => { const st = editSteps.find(s => s.engine === 'etiqueta'), L = flipEtiqueta.layout(st.params.formato); return [L.nombre[0] + L.nombre[3] / 2, L.nombre[1] - L.nombre[2] * 0.3]; }),
    async shot(name) {
      if (!evid) return;
      await page.screenshot({ path: path.join(evid, (desk ? 'escritorio' : 'telefono') + '-' + ENGINE + '-' + String(++shotN).padStart(2, '0') + '-' + name + '.jpg'), type: 'jpeg', quality: 55, scale: 'css' });
    },
    done(task, extra) { toques[(desk ? 'computadora' : 'telefono') + ' ' + task] = { toques: K.n, pasos: K.log.slice() }; step(task + ' · ' + K.n + ' toques', Object.assign({ pasos: K.log.join(' → ') }, extra || {})); K.reset(); },
  };
  void n;
  return K;
}
async function download(page, action, name) {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), action()]);
  const target = path.join(out, name + path.extname(file.suggestedFilename()));
  await file.saveAs(target);
  return target;
}
const look = (page, file) => page.evaluate(async ({ b64 }) => {
  const bm = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/jpeg' }));
  const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0);
  const v = document.createElement('canvas'); v.width = editCanvas.width; v.height = editCanvas.height; v.getContext('2d').drawImage(editCanvas, 0, 0);
  const nat = _editSourceDims(), want = _estudioMedida(nat.w, nat.h, 'foto');
  return { w: bm.width, h: bm.height, want, corr: FlipKit.correlation(FlipKit.luma(c, null, [48, 36]), FlipKit.luma(v, null, [48, 36])) };
}, { b64: fs.readFileSync(file).toString('base64') });

async function enterEstudio(page, K) {
  if (CHROME || K.desk) await openModule(page, 'edit');
  else { await page.locator('#shellModule').dispatchEvent('click'); await page.locator('#shellLauncher [data-module="edit"]').dispatchEvent('click'); }
  await page.waitForFunction(() => activeTab === 'edit' && editRunning && window.flipEstudio, null, { timeout: 15000 });
  await page.waitForTimeout(700);
}
async function boot(page) {
  if (CHROME) await page.locator('#btnSplashOriginal').click();
  else await page.locator('#btnSplashOriginal').dispatchEvent('click');
  await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
}

// ════════════════════════════════ TELÉFONO ════════════════════════════════
async function telefono(browser) {
  const { context, page, errors } = await openFlip(browser, { boot: false, ...(CHROME ? { sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 } } : {}) });
  await boot(page);
  const K = kit(page, false);
  await enterEstudio(page, K);
  // 0 · Al entrar vacío: el lienzo manda, dos acciones a la vista, pocas teclas
  const e0 = { estado: await K.estado(), lienzo: await K.lienzo(), teclas: await K.teclas(), pila: await K.pila() };
  assert.ok(e0.estado.movil, 'el teléfono usa la disposición de teléfono');
  assert.deepEqual(e0.pila, [], 'CAPAS arranca vacío');
  assert.ok(await K.visible('#estudioVacio [data-es="foto"]') && await K.visible('#estudioVacio [data-es="dibujar"]'), 'FOTO y DIBUJAR a la vista');
  assert.ok(await K.visible('#estudioTira [data-es="fuente"]') && await K.visible('#estudioMas'), 'la tira: la fuente y «+»');
  for (const sel of ['#btnEditAddCam', '#editSrcPhoto', '#editLayersList']) assert.equal(await K.visible(sel), false, 'sin teclas de más a la vista: ' + sel);
  assert.ok(e0.lienzo.h >= e0.lienzo.vh * 0.6, 'el lienzo ocupa casi todo el alto: ' + JSON.stringify(e0.lienzo));
  assert.ok(e0.teclas <= 8, 'pocas teclas a la vista: ' + e0.teclas);
  await K.shot('entrada');
  step('entrada vacía: lienzo grande, FOTO y DIBUJAR, tira', { lienzo: e0.lienzo, teclas: e0.teclas });

  // (a) foto y encima un dibujo
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), K.tap('#estudioVacio [data-es="foto"]', 'FOTO')]);
  await chooser.setFiles(FOTO); K.count('elegir la foto');
  await page.waitForFunction(() => editSource.type === 'photo' && _editPhotoImg, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  await K.tap('#estudioVacio [data-es="dibujar"]', 'DIBUJAR');
  const ea = await K.estado(), la = await K.lienzo();
  assert.ok(ea.pleno && ea.dibujando, 'DIBUJAR pasa a pantalla completa, dibujando: ' + JSON.stringify(ea));
  assert.ok(la.share >= 0.55, 'a pantalla completa el lienzo es casi toda la pantalla: ' + JSON.stringify(la));
  assert.ok(await K.visible('.trazo-panel [data-tz="pincel"][data-v="neon"]') && await K.visible('#estudioDeshacer') && await K.visible('#estudioSalir'), 'encima, solo pincel/color/grosor, deshacer y salir');
  assert.equal(await K.visible('#shellTop'), false, 'sin la barra de arriba');
  const dock = await K.box('#editHUD');
  assert.ok(la.bottom <= dock.y + 2, 'las herramientas no tapan el lienzo: ' + JSON.stringify({ lienzo: la, herramientas: dock.y }));
  await K.drag([await K.canvasPt(0.2, 0.25), await K.canvasPt(0.4, 0.4), await K.canvasPt(0.62, 0.22), await K.canvasPt(0.75, 0.45)], 'el trazo');
  const tid = await page.evaluate(() => editSteps.find(s => s.engine === 'trazo').params.id);
  assert.equal(await page.evaluate(i => flipTrazo.strokes(i).length, tid), 1, 'el dedo dibuja');
  await K.shot('a-dibujando');
  await K.tap('#estudioSalir', 'SALIR');
  const ea2 = await K.estado();
  assert.ok(!ea2.pleno && !ea2.dibujando, 'SALIR vuelve y deja de dibujar');
  K.done('(a) foto y encima un dibujo', { lienzoDibujando: la.w + 'x' + la.h, share: la.share });

  // (b) etiqueta: añadir, texto, mover
  await K.tap('#estudioMas', '+');
  assert.ok(await K.visible('#btnEditAddEtiqueta .es-carta'), 'cada cosa que se añade, con su miniatura');
  await K.shot('b-anadir');
  await K.tap('#btnEditAddEtiqueta', 'ETIQUETA');
  let eb = await K.estado();
  const etq0 = await page.evaluate(() => { const s = editSteps.find(x => x.engine === 'etiqueta'); return { mesa: s.params.mesa, xf: s.xf }; });
  assert.equal(eb.obj && eb.obj.kind, 'etiqueta', 'la etiqueta nueva queda elegida');
  assert.ok(await page.evaluate(() => document.getElementById('estudioMarco').classList.contains('es-ver')), 'con su contorno y agarraderas');
  assert.equal(etq0.mesa, 'IMAGEN', 'llega como pegatina, sobre la imagen');
  const [nfx, nfy] = await K.nombrePt();
  const np = await K.etqPt(nfx, nfy);
  await K.doubleTapAt(np[0], np[1], 'dos toques sobre el nombre');
  assert.ok(await K.visible('#estudioTexto input[data-campo="nombre"]'), 'dos toques: su texto se edita ahí mismo');
  await page.keyboard.type('Flip'); K.count('escribir');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => editSteps.find(s => s.engine === 'etiqueta').params.nombre), 'Flip', 'el texto llega a la etiqueta');
  assert.equal(await K.visible('#estudioTexto input'), false, 'y el editor se va');
  const c0 = await K.etqPt(0.5, 0.5);
  await K.drag([c0, [c0[0] + 40, c0[1] + 30], [c0[0] + 70, c0[1] + 55]], 'arrastrar la etiqueta');
  const xf1 = await page.evaluate(() => editSteps.find(s => s.engine === 'etiqueta').xf);
  assert.ok(xf1.x > etq0.xf.x + 0.08 && xf1.y > etq0.xf.y + 0.04, 'arrastrar la mueve: ' + JSON.stringify({ antes: etq0.xf, ahora: xf1 }));
  const c1 = await K.etqPt(0.5, 0.5);
  if (CHROME) await K.pinch([c1[0] - 30, c1[1]], [c1[0] + 30, c1[1]], [c1[0] - 52, c1[1] - 19], [c1[0] + 52, c1[1] + 19], 'pellizcar');
  else { const se = await K.box('#estudioMarco .es-asa[data-asa="se"]'); await K.drag([[se.x + se.width / 2, se.y + se.height / 2], [se.x + 40, se.y + 50]], 'tirar de la esquina'); }
  const xf2 = await page.evaluate(() => editSteps.find(s => s.engine === 'etiqueta').xf);
  assert.ok(xf2.s > xf1.s * 1.25, 'pellizcar la agranda: ' + JSON.stringify({ antes: xf1.s, ahora: xf2.s }));
  if (CHROME) assert.ok(xf2.r > 0.2 && xf2.r < 0.5, 'y la gira: ' + xf2.r);
  await K.shot('b-etiqueta');
  K.done('(b) etiqueta: añadir, texto y mover', { xf: xf2 });

  // (c) la cámara dentro de una ventana
  await K.tap('#estudioTira [data-es="fuente"]', 'la fuente (miniatura)');
  await K.tap('#editSrcCam', 'CÁMARA');
  await page.waitForFunction(() => editSource.type === 'cam' && vid.videoWidth > 0, null, { timeout: 15000 });
  assert.equal((await K.estado()).hoja, '', 'elegida la fuente, su hoja se va');
  await K.tap('#estudioMas', '+');
  await K.tap('#btnEditAddVentana', 'VENTANA');
  await page.waitForTimeout(700);
  const ec = await K.estado();
  const win = await page.evaluate(() => { const last = editSteps[editSteps.length - 1]; return { engine: last.engine, fondo: last.params.fondo, center: FlipKit.stats(editCanvas, [0.4, 0.4, 0.2, 0.2]), corner: FlipKit.stats(editCanvas, [0, 0, 0.06, 0.04]) }; });
  assert.ok(win.engine === 'trazo' && win.fondo, 'VENTANA es una capa TRAZO con fondo negro: ' + JSON.stringify(win));
  assert.equal(ec.obj && ec.obj.kind, 'trazo', 'y su ventana queda elegida');
  assert.ok(win.corner.r + win.corner.g + win.corner.b < 30 && win.center.r + win.center.g + win.center.b > 60, 'la cámara se ve dentro de la ventana, fuera negro: ' + JSON.stringify(win));
  const vid0 = await page.evaluate(() => { const s = editSteps[editSteps.length - 1]; return flipTrazo.strokes(s.params.id)[0]; });
  const w0 = await K.canvasPt(0.5, 0.5);
  await K.drag([w0, [w0[0] - 30, w0[1] + 20], [w0[0] - 50, w0[1] + 40]], 'mover la ventana');
  const vid1 = await page.evaluate(() => { const s = editSteps[editSteps.length - 1]; return flipTrazo.strokes(s.params.id)[0]; });
  assert.ok(vid1.dx < vid0.dx - 0.05 && vid1.dy > vid0.dy + 0.03, 'arrastrar mueve la ventana: ' + JSON.stringify([vid0.dx, vid1.dx]));
  await K.shot('c-ventana');
  K.done('(c) la cámara dentro de una ventana');

  // (d) reordenar, apagar, quitar
  assert.deepEqual(await K.pila(), ['trazo', 'etiqueta', 'trazo'], 'pila antes de ordenar');
  const t2 = await K.box('#estudioTira .es-tile[data-i="2"]'), t1 = await K.box('#estudioTira .es-tile[data-i="1"]');
  await K.drag([[t2.x + t2.width / 2, t2.y + 20], [t2.x + t2.width / 2 - 30, t2.y + 22], [t1.x + t1.width / 2, t1.y + 22]], 'arrastrar la miniatura de VENTANA');
  const order = await page.evaluate(() => editSteps.map(s => s.engine + (s.engine === 'trazo' && s.params.fondo ? '(ventana)' : '')));
  assert.deepEqual(order, ['trazo', 'trazo(ventana)', 'etiqueta'], 'arrastrar una miniatura la reordena');
  await K.tap('#estudioTira .es-tile[data-i="2"]', 'la miniatura de ETIQUETA');
  assert.ok(await K.visible('#editLayersList [data-act="bypass"][data-i="2"]'), 'elegida, sus mandos abajo');
  assert.equal(await page.locator('#editLayersList [data-act="bypass"][data-i="2"]').textContent(), 'ENCENDIDA', 'el estado como ficha');
  await K.tap('#editLayersList [data-act="bypass"][data-i="2"]', 'APAGAR (ficha)');
  assert.deepEqual(await K.pila(), ['trazo', 'trazo', 'etiqueta·off'], 'apagada');
  await K.tap('#editLayersList [data-act="remove"][data-i="2"]', 'QUITAR');
  assert.deepEqual(await K.pila(), ['trazo', 'trazo'], 'quitada');
  await K.shot('d-quitada');
  K.done('(d) reordenar, apagar y quitar');

  // (e) deshacer el error (y rehacer)
  await K.tap('#estudioDeshacer', 'DESHACER');
  const back = await page.evaluate(() => { const s = editSteps.find(x => x.engine === 'etiqueta'); return s && { nombre: s.params.nombre, on: s.on, xf: s.xf }; });
  assert.ok(back && back.nombre === 'Flip' && back.on === false, 'DESHACER devuelve la etiqueta, con su texto: ' + JSON.stringify(back));
  assert.deepEqual(back.xf, xf2, 'y en su sitio');
  await K.shot('e-deshecho');
  K.done('(e) deshacer el error');
  await K.tap('#estudioRehacer', 'REHACER');
  assert.deepEqual(await K.pila(), ['trazo', 'trazo'], 'REHACER la vuelve a quitar');
  await K.tap('#estudioDeshacer', 'DESHACER'); await K.tap('#estudioDeshacer', 'DESHACER');
  assert.deepEqual(await K.pila(), ['trazo', 'trazo', 'etiqueta'], 'y otra vez atrás, encendida');
  // quitar la capa del dibujo y deshacer: vuelve con sus trazos
  await K.tap('#estudioTira .es-tile[data-i="0"]', 'la miniatura de TRAZO');
  if ((await K.estado()).pleno) await K.tap('#estudioSalir', 'SALIR');
  await K.tap('#editLayersList [data-act="remove"][data-i="0"]', 'QUITAR');
  assert.ok(!(await page.evaluate(i => editSteps.some(s => s.params && s.params.id === i), tid)), 'la capa del dibujo se fue');
  await K.tap('#estudioDeshacer', 'DESHACER');
  assert.equal(await page.evaluate(i => editSteps.some(s => s.params && s.params.id === i) && flipTrazo.strokes(i).length, tid), 1, 'DESHACER la devuelve con su trazo');
  K.reset();
  step('rehacer y deshacer de ida y vuelta; una capa TRAZO quitada vuelve con sus trazos');

  // (f) foto y video
  await page.evaluate(() => { flipEstudio.elegir(null); });
  const photo = await look(page, await download(page, () => K.tap('#deckShutter', 'disparar'), 'telefono-foto'));
  assert.deepEqual([photo.w, photo.h], [photo.want.w, photo.want.h], 'la foto sale a la medida de la fuente');
  assert.ok(photo.corr > 0.8, 'la foto es la vista (sin contorno ni teclas): ' + photo.corr);
  await K.tap('#deckModeSwitch', 'VIDEO');
  await K.tap('#deckShutter', 'grabar');
  await page.waitForFunction(() => _editRecDims && editCanvas.width === _editRecDims.w, null, { timeout: 10000 });
  await page.waitForTimeout(1200);
  await K.shot('f-grabando');
  await page.waitForTimeout(1000);
  const clip = await download(page, () => K.tap('#deckShutter', 'parar'), 'telefono-video');
  const info = probe(clip), v = info.streams.find(s => s.codec_type === 'video');
  assert.ok(v && +v.nb_read_frames > 10, 'el video sale con cuadros: ' + JSON.stringify(v));
  await page.waitForFunction(() => !_editRecDims, null, { timeout: 10000 });
  K.done('(f) foto y video', { foto: photo.w + 'x' + photo.h, video: v.width + 'x' + v.height + ' · ' + v.nb_read_frames + ' cuadros' });
  if (CHROME) await page.locator('#deckModeSwitch').tap(); else await page.locator('#deckModeSwitch').dispatchEvent('click');

  // (g) volver al día siguiente: con la foto de fuente, recargar
  await page.locator('#estudioTira [data-es="fuente"]').click();
  const [ch2] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#editSrcPhoto').click()]);
  await ch2.setFiles(FOTO);
  await page.waitForFunction(() => editSource.type === 'photo' && _editPhotoImg, null, { timeout: 15000 });
  await page.waitForTimeout(900);
  const before = await page.evaluate(i => ({ pila: editSteps.map(s => s.engine), xf: (editSteps.find(s => s.engine === 'etiqueta') || {}).xf, trazos: flipTrazo.strokes(i).length }), tid);
  await page.evaluate(() => { flipTrazo.saveNow(); saveSettings(); });
  await page.waitForTimeout(400);
  await page.reload();
  K.reset();
  K.count('abrir FLIP'); await boot(page);
  K.count('tecla de módulo'); K.count('ESTUDIO');
  await enterEstudio(page, K);
  await page.waitForFunction(() => editSource.type === 'photo' && _editPhotoImg, null, { timeout: 15000 });
  await page.waitForTimeout(600);
  const after = await page.evaluate(i => ({ pila: editSteps.map(s => s.engine), xf: (editSteps.find(s => s.engine === 'etiqueta') || {}).xf, trazos: flipTrazo.strokes(i).length, ratio: +(editCanvas.width / editCanvas.height).toFixed(2) }), tid);
  assert.deepEqual(after.pila, before.pila, 'vuelve la pila');
  assert.deepEqual(after.xf, before.xf, 'la etiqueta en su sitio');
  assert.equal(after.trazos, before.trazos, 'los trazos');
  assert.ok(Math.abs(after.ratio - 0.75) < 0.02, 'y la foto de fuente (3:4), sin buscarla otra vez: ' + after.ratio);
  await K.shot('g-vuelta');
  K.done('(g) volver y encontrarlo', after);
  // costo de lo que añade ESTUDIO al tacto (miniaturas de la tira)
  await page.evaluate(() => flipEstudio.costoCero());
  await page.waitForTimeout(2500);
  const costo = await page.evaluate(() => flipEstudio.costo());
  step('costo de la tira (cuatro veces por segundo)', costo);
  assert.deepEqual(errors, [], 'sin errores de página');
  await context.close();
  return costo;
}

// ════════════════════════════════ COMPUTADORA ════════════════════════════════
async function computadora(browser) {
  const { context, page, errors } = await openFlip(browser, { desktop: true, boot: false, ...(CHROME ? { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } } : {}) });
  await boot(page);
  const K = kit(page, true); K.desk = true;
  await enterEstudio(page, K);
  const e0 = await K.estado();
  assert.equal(e0.movil, false, 'la computadora conserva su disposición');
  for (const sel of ['#editSrcPhoto', '#btnEditAddCam', '#btnEditAddTrazo', '#btnEditAddEtiqueta']) assert.ok(await K.visible(sel), 'a un clic, como siempre: ' + sel);
  await K.shot('entrada');
  // (a)
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), K.tap('#editSrcPhoto', 'FOTO')]);
  await chooser.setFiles(FOTO); K.count('elegir la foto');
  await page.waitForFunction(() => editSource.type === 'photo' && _editPhotoImg, null, { timeout: 15000 });
  await K.tap('#btnEditAddTrazo', '+ CAPA TRAZO');
  const la = await K.lienzo();
  assert.ok(la.share >= 0.25 && la.h >= 560, 'dibujando, el lienzo sigue grande (antes, 178 × 236): ' + JSON.stringify(la));
  await K.drag([await K.canvasPt(0.2, 0.25), await K.canvasPt(0.45, 0.4), await K.canvasPt(0.7, 0.3)], 'el trazo');
  const tid = await page.evaluate(() => editSteps.find(s => s.engine === 'trazo').params.id);
  assert.equal(await page.evaluate(i => flipTrazo.strokes(i).length, tid), 1, 'el ratón dibuja');
  assert.ok(await page.evaluate(() => !!document.querySelector('#editLayersList .edit-layer-row .es-fila-mini')), 'cada fila de capa con su miniatura');
  await K.shot('a-dibujo');
  K.done('(a) foto y encima un dibujo', { lienzo: la.w + 'x' + la.h });
  await page.locator('#editLayersList [data-act="trazotoggle"]').click();   // (deja de dibujar, como siempre: su ✎)
  // (b)
  await K.tap('#btnEditAddEtiqueta', '+ CAPA ETIQUETA');
  assert.ok(await K.visible('.edit-etq-panel'), 'su panel a la vista, como siempre');
  const [nfx, nfy] = await K.nombrePt();
  const np = await K.etqPt(nfx, nfy);
  await K.doubleTapAt(np[0], np[1], 'doble clic en el nombre');
  assert.ok(await K.visible('#estudioTexto input[data-campo="nombre"]'), 'doble clic: el texto se edita ahí mismo');
  await page.keyboard.type('Flip'); K.count('escribir');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => editSteps.find(s => s.engine === 'etiqueta').params.nombre), 'Flip', 'el texto llega');
  const x0 = await page.evaluate(() => editSteps.find(s => s.engine === 'etiqueta').xf);
  const c0 = await K.etqPt(0.5, 0.5);
  await K.drag([c0, [c0[0] + 60, c0[1] + 40], [c0[0] + 100, c0[1] + 60]], 'arrastrar');
  await page.mouse.move(c0[0] + 100, c0[1] + 60);
  await page.mouse.wheel(0, -300); K.count('rueda');
  await page.waitForTimeout(500);
  const x1 = await page.evaluate(() => editSteps.find(s => s.engine === 'etiqueta').xf);
  assert.ok(x1.x > x0.x + 0.05 && x1.s > x0.s * 1.2, 'arrastrar la mueve y la rueda la agranda: ' + JSON.stringify({ antes: x0, ahora: x1 }));
  assert.ok(await page.evaluate(() => document.body.classList.contains('es-sobre')), 'el cursor de mover sobre ella');
  // teclado: flechas, Ctrl+D, Supr, Ctrl+Z
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowRight');
  await page.waitForTimeout(400);
  const x2 = await page.evaluate(() => editSteps.find(s => s.engine === 'etiqueta').xf);
  assert.ok(x2.x > x1.x, 'las flechas la mueven');
  await page.keyboard.press('Control+d');
  assert.equal(await page.evaluate(() => editSteps.filter(s => s.engine === 'etiqueta').length), 2, 'Ctrl+D la duplica');
  await page.keyboard.press('Delete');
  assert.equal(await page.evaluate(() => editSteps.filter(s => s.engine === 'etiqueta').length), 1, 'Supr quita la elegida');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => editSteps.filter(s => s.engine === 'etiqueta').length), 2, 'Ctrl+Z la devuelve');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => editSteps.filter(s => s.engine === 'etiqueta').length), 1, 'y otra vez, antes de duplicar');
  await K.shot('b-etiqueta');
  K.done('(b) etiqueta: añadir, texto y mover', { xf: x1 });
  // (c)
  await K.tap('#editSrcCam', 'CAM');
  await page.waitForFunction(() => editSource.type === 'cam' && vid.videoWidth > 0, null, { timeout: 15000 });
  await K.tap('#btnEditAddVentana', '+ CAPA VENTANA');
  await page.waitForTimeout(600);
  const win = await page.evaluate(() => ({ center: FlipKit.stats(editCanvas, [0.4, 0.4, 0.2, 0.2]), corner: FlipKit.stats(editCanvas, [0, 0, 0.05, 0.05]) }));
  assert.ok(win.corner.r + win.corner.g + win.corner.b < 30 && win.center.r + win.center.g + win.center.b > 60, 'la cámara dentro de la ventana: ' + JSON.stringify(win));
  K.done('(c) la cámara dentro de una ventana');
  // (d) con las teclas de siempre
  await K.tap('#editLayersList [data-act="down"][data-i="1"]', '▼ (etiqueta)');
  assert.deepEqual(await K.pila(), ['trazo', 'trazo', 'etiqueta'], '▼ la manda después');
  await K.tap('#editLayersList [data-act="bypass"][data-i="2"]', '◉');
  await K.tap('#editLayersList [data-act="remove"][data-i="2"]', '✕');
  assert.deepEqual(await K.pila(), ['trazo', 'trazo'], 'apagada y quitada');
  K.done('(d) reordenar, apagar y quitar');
  // (e)
  await page.keyboard.press('Control+z'); K.count('Ctrl+Z'); await page.waitForTimeout(200);
  assert.deepEqual(await K.pila(), ['trazo', 'trazo', 'etiqueta·off'], 'Ctrl+Z la devuelve');
  assert.ok(await K.visible('#estudioDeshacer'), 'y DESHACER a la vista sobre el lienzo');
  K.done('(e) deshacer el error');
  // pantalla completa también aquí
  await page.locator('#estudioPleno').click();
  const lp = await K.lienzo();
  assert.ok((await K.estado()).pleno && (lp.h >= lp.vh - 4 || lp.w >= lp.vw - 4), 'pantalla completa: el lienzo a todo lo alto o lo ancho ' + JSON.stringify(lp));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  assert.equal((await K.estado()).pleno, false, 'Esc sale');
  // (f)
  const photo = await look(page, await download(page, () => K.tap('#deckShutter', 'disparar'), 'escritorio-foto'));
  assert.deepEqual([photo.w, photo.h], [photo.want.w, photo.want.h], 'la foto a la medida de la fuente');
  await K.tap('#deckModeSwitch', 'VIDEO');
  await K.tap('#deckShutter', 'grabar');
  await page.waitForFunction(() => _editRecDims, null, { timeout: 10000 });
  await page.waitForTimeout(1800);
  const clip = await download(page, () => K.tap('#deckShutter', 'parar'), 'escritorio-video');
  const v = probe(clip).streams.find(s => s.codec_type === 'video');
  assert.ok(v && +v.nb_read_frames > 10, 'el video sale');
  await page.waitForFunction(() => !_editRecDims, null, { timeout: 10000 });
  K.done('(f) foto y video');
  await page.locator('#deckModeSwitch').click();
  // (g)
  const [ch2] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#editSrcPhoto').click()]);
  await ch2.setFiles(FOTO);
  await page.waitForFunction(() => editSource.type === 'photo' && _editPhotoImg, null, { timeout: 15000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => { flipTrazo.saveNow(); saveSettings(); });
  await page.reload();
  K.count('abrir FLIP'); await boot(page);
  K.count('tecla de módulo'); K.count('ESTUDIO');
  await enterEstudio(page, K);
  await page.waitForFunction(() => editSource.type === 'photo' && _editPhotoImg, null, { timeout: 15000 });
  assert.deepEqual(await K.pila(), ['trazo', 'trazo', 'etiqueta·off'], 'vuelve la pila');
  K.done('(g) volver y encontrarlo');
  assert.deepEqual(errors, [], 'sin errores de página');
  await context.close();
}

(async () => {
  const browser = await launch();
  const costo = await telefono(browser);
  await computadora(browser);
  if (evid) fs.writeFileSync(path.join(evid, 'toques-' + ENGINE + '.json'), JSON.stringify({ toques, costo }, null, 1));
  await browser.close();
  console.log('estudio-tacto ' + ENGINE + ': todo en orden · ' + out);
})().catch(error => { console.error(error); process.exit(1); });
