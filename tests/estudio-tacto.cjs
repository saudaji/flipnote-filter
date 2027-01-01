// ESTUDIO al tacto (docs/estudio-tacto.js, v137): las tareas de una persona, con punteros de verdad, contando toques.
// Teléfono (Pixel emulado, toque; con FLIP_ENGINE=webkit, el iPhone de Playwright) y computadora (1280 × 800, ratón):
//   (a) poner una textura de FONDO (un toque desde la hoja FONDO) y encima un dibujo (DIBUJAR · LISTO, sin
//       pantalla completa: la barra no se mueve y las herramientas no tapan el lienzo)
//   (b) añadir una etiqueta, cambiarle el texto (su acción TEXTO, pegada a ella) y moverla (arrastrar; pellizcar)
//   (c) añadir un texto suelto: escribirlo ahí mismo y moverlo
//   (d) meter la cámara dentro de una ventana (fondo CÁMARA y tarjeta VENTANA)
//   (e) reordenar (◀ ATRÁS y arrastrar su miniatura), ocultar y borrar capas; borrar UN trazo (solo ese)
//   (f) deshacer el error (DESHACER global; también devuelve una capa de dibujo con sus trazos) y rehacer
//   (g) sacar la foto y un video (las vías de siempre)
//   (h) volver «al día siguiente» (recargar) y encontrarlo todo: la pila, los trazos, el sitio de la etiqueta y la foto
//   (i) lo que guardó la v136 en un teléfono de verdad (fuente WMP; un dibujo con FONDO NEGRO y dos TEXTURA en
//       relieve) abre igual; un fondo de textura nuevo se ve detrás del dibujo y vuelve al recargar
// En cada estado: ninguna tecla o texto se cruza con otro ni queda cortado, y nada fijo encima de la imagen.
// En Chromium los dedos son toques reales (CDP: un dedo y dos); en WebKit, el ratón.
//   FLIP_URL=http://127.0.0.1:8760 node tests/estudio-tacto.cjs [carpeta]      (FLIP_ENGINE=webkit para Safari)
//   ESTUDIO_TACTO_EVIDENCIA=<carpeta> guarda capturas chicas de cada tarea y los toques en toques.json.
//   ESTUDIO_TACTO_ALTO=821 prueba el teléfono a 395 × 821 (uno alto de verdad) en vez de 395 × 741.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip, openModule, entraCapas, probe, ENGINE } = require('./lib/harness.cjs');

const out = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flip-estudio-tacto-')));
fs.mkdirSync(out, { recursive: true });
const evid = process.env.ESTUDIO_TACTO_EVIDENCIA ? path.resolve(process.env.ESTUDIO_TACTO_EVIDENCIA) : '';
if (evid) fs.mkdirSync(evid, { recursive: true });
const ALTO = +process.env.ESTUDIO_TACTO_ALTO || 0;
const CHROME = ENGINE === 'chromium';
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const toques = {};

// Una foto vertical de teléfono (3:4) con una marca clara en el centro.
const FOTO = path.join(out, 'foto-3x4.jpg');
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1200x1600', '-frames:v', '1', '-q:v', '4', FOTO]);

function kit(page, desk) {
  let cdp = null, shotN = 0;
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
    // Teclas visibles de ESTUDIO (lienzo, barra, hoja o consola, tira): sin contar el pupitre ni la barra de arriba.
    // fuera: solo las de fuera de la hoja (barra, tira y sobre el lienzo).
    teclas: fuera => page.evaluate(fuera => [...document.querySelectorAll('#editArea button, #estudioBarra button, #estudioTira button' + (fuera ? '' : ', #editHUD button'))].filter(b => { const r = b.getBoundingClientRect(); const s = getComputedStyle(b); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && r.bottom > 0 && r.top < innerHeight; }).length, !!fuera),
    // Ninguna tecla, ficha o texto de ESTUDIO se cruza con otro ni queda cortado; nada fijo encima de la imagen.
    async limpio(donde) {
      const r = await page.evaluate(() => {
        const vw = innerWidth, vh = innerHeight;
        const caja = el => {
          const b = el.getBoundingClientRect();
          let l = b.left, t = b.top, ri = b.right, bo = b.bottom;
          for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
            const s = getComputedStyle(n);
            if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return null;
            if (n !== el && (s.overflowX !== 'visible' || s.overflowY !== 'visible')) { const q = n.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); ri = Math.min(ri, q.right); bo = Math.min(bo, q.bottom); }
          }
          l = Math.max(l, 0); t = Math.max(t, 0); ri = Math.min(ri, vw); bo = Math.min(bo, vh);
          return ri - l >= 2 && bo - t >= 2 ? { l, t, r: ri, b: bo } : null;
        };
        const nom = el => (el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]) + ' «' + (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 18) + '»';
        const els = [...document.querySelectorAll('#estudioBarra button, #estudioTira button, .es-tile span, #editHUD button, #editHUD input, #estudioAcciones button, #estudioMarco, #modeDeck button, #modeDeck .hw-print, #shellTop button, #shellTop .lcd')].map(el => ({ el, c: caja(el) })).filter(x => x.c);
        const cruces = [];
        for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
          const a = els[i], b = els[j];
          if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
          if (a.el.parentNode === b.el.parentNode && a.el.parentNode.matches('.deck-mode')) continue;   // (v180: «foto video» va escrito dentro de su tecla)
          if ((a.el.id === 'estudioMarco') !== (b.el.id === 'estudioMarco') && (a.el.closest('#estudioAcciones') || b.el.closest('#estudioAcciones'))) continue;   // (las acciones van pegadas al contorno)
          const x = Math.min(a.c.r, b.c.r) - Math.max(a.c.l, b.c.l), y = Math.min(a.c.b, b.c.b) - Math.max(a.c.t, b.c.t);
          if (x > 1.5 && y > 1.5) cruces.push(nom(a.el) + ' × ' + nom(b.el));
        }
        const cortados = [];
        for (const el of document.querySelectorAll('#estudioBarra *, #estudioTira *, #editHUD *, #estudioAcciones *, #modeDeck *, #shellTop *')) {
          if (!caja(el) || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
          if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) cortados.push(nom(el) + ' ' + el.scrollWidth + '>' + el.clientWidth);
        }
        const c = caja(editCanvas);
        const sobre = c ? [...document.querySelectorAll('#editArea button, #estudioBarra button, #estudioTira button, #editHUD button')].filter(el => !el.closest('#estudioAcciones')).map(el => ({ el, k: caja(el) })).filter(x => x.k && Math.min(x.k.r, c.r) - Math.max(x.k.l, c.l) > 2 && Math.min(x.k.b, c.b) - Math.max(x.k.t, c.t) > 2).map(x => nom(x.el)) : [];
        return { cruces, cortados, sobre };
      });
      assert.deepEqual(r.cruces, [], donde + ': nada se cruza');
      assert.deepEqual(r.cortados, [], donde + ': ningún texto cortado');
      assert.deepEqual(r.sobre, [], donde + ': nada fijo encima de la imagen');
    },
    // Dónde queda en pantalla un punto de la estampilla (fracciones de la estampilla, con su sitio y su giro).
    etqPt: (fx, fy) => page.evaluate(([fx, fy]) => {
      const st = editSteps.find(s => s.engine === 'etiqueta'), c = editCanvas, r = c.getBoundingClientRect(), k = r.width / c.width;
      const R = flipEtiqueta.geometry(c.width, c.height, st.params.formato), xf = st.xf || { x: 0, y: 0, s: 1, r: 0 };
      const lx = (fx - 0.5) * R.w * xf.s, ly = (fy - 0.5) * R.h * xf.s, cs = Math.cos(xf.r), sn = Math.sin(xf.r);
      const cx = R.x + R.w / 2 + xf.x * c.width, cy = R.y + R.h / 2 + xf.y * c.height;
      return [r.left + (cx + lx * cs - ly * sn) * k, r.top + (cy + lx * sn + ly * cs) * k];
    }, [fx, fy]),
    // El centro de un texto suelto en pantalla.
    txtPt: () => page.evaluate(() => { const st = editSteps.find(s => s.engine === 'texto'), c = editCanvas, r = c.getBoundingClientRect(), k = r.width / c.width; return [r.left + (c.width / 2 + st.xf.x * c.width) * k, r.top + (c.height / 2 + st.xf.y * c.height) * k]; }),
    // El centro de un trazo en pantalla.
    trazoPt: (tid, n) => page.evaluate(([tid, n]) => { const s = flipTrazo.strokes(tid)[n], c = editCanvas, r = c.getBoundingClientRect(), S = Math.min(c.width, c.height), k = r.width / c.width; const x = (s.bbox[0] + s.bbox[2]) / 2 + s.dx, y = (s.bbox[1] + s.bbox[3]) / 2 + s.dy; return [r.left + (c.width / 2 + x * S) * k, r.top + (c.height / 2 + y * S) * k]; }, [tid, n]),
    async shot(name) {
      if (!evid) return;
      await page.screenshot({ path: path.join(evid, (desk ? 'escritorio' : 'telefono' + (ALTO || '')) + '-' + ENGINE + '-' + String(++shotN).padStart(2, '0') + '-' + name + '.jpg'), type: 'jpeg', quality: 55, scale: 'css' });
    },
    done(task, extra) { toques[(desk ? 'computadora' : 'telefono') + ' ' + task] = { toques: K.n, pasos: K.log.slice() }; step(task + ' · ' + K.n + ' toques', Object.assign({ pasos: K.log.join(' → ') }, extra || {})); K.reset(); },
  };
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
// Dos texturas en la biblioteca, como las que deja ESCÁNER: un papel crema y una tela azul a rayas.
const sembrar = page => page.evaluate(async () => {
  const hacer = fn => { const c = document.createElement('canvas'); c.width = c.height = 256; fn(c.getContext('2d')); return new Promise(r => c.toBlob(r, 'image/png')); };
  const papel = await hacer(x => { x.fillStyle = '#d9c9a3'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 1800; i++) { x.fillStyle = 'rgba(90,70,40,.2)'; x.fillRect((i * 97) % 256, (i * 57) % 256, 2, 2); } });
  const tela = await hacer(x => { x.fillStyle = '#2f5d8c'; x.fillRect(0, 0, 256, 256); x.strokeStyle = 'rgba(255,255,255,.25)'; for (let i = 0; i < 256; i += 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke(); } });
  return [await flipTexturas.add({ blob: papel, continua: true, nombre: 'PAPEL 1' }), await flipTexturas.add({ blob: tela, continua: true, nombre: 'TELA 1' })];
});
// El color medio de una zona del lienzo (fracciones).
const zona = (page, r) => page.evaluate(r => FlipKit.stats(editCanvas, r), r);

async function enterEstudio(page, K) {
  await entraCapas(page);   // (estudio-uno: CAPAS sin tecla en MODOS; se entra por programa, en los dos motores)
  await page.waitForFunction(() => activeTab === 'edit' && editRunning && window.flipEstudio, null, { timeout: 15000 });
  await page.waitForTimeout(700);
}
async function boot(page) {
  if (CHROME) await page.locator('#btnSplashOriginal').click();
  else await page.locator('#btnSplashOriginal').dispatchEvent('click');
  await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
}
const telefonoCtx = () => (ALTO ? { context: { viewport: { width: 395, height: ALTO } } } : {});

// ════════════════════════════════ TELÉFONO ════════════════════════════════
async function telefono(browser) {
  const { context, page, errors } = await openFlip(browser, { boot: false, ...telefonoCtx(), ...(CHROME ? { sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 } } : {}) });
  await boot(page);
  const K = kit(page, false);
  const texIds = await sembrar(page);
  await enterEstudio(page, K);
  // 0 · Al entrar vacío: FONDO primero (su hoja abierta), la barra con AÑADIR y DIBUJAR, pocas teclas fuera
  const e0 = { estado: await K.estado(), teclas: await K.teclas(true), pila: await K.pila() };
  assert.ok(e0.estado.movil, 'el teléfono usa la disposición de teléfono');
  assert.deepEqual(e0.pila, [], 'CAPAS arranca vacío');
  assert.equal(e0.estado.hoja, 'fondo', 'vacío y con la cámara: la hoja FONDO ya abierta');
  for (const sel of ['#editSrcCam', '#editSrcPhoto', `#estudioFondo .es-fondo-t[data-tex-id="${texIds[0]}"]`, '#estudioFondo .es-fondo-c[data-color]', '#estudioMas', '#estudioDibujar', '#estudioDeshacer', '#estudioTira [data-es="fuente"]'])
    assert.ok(await K.visible(sel), 'a la vista al entrar: ' + sel);
  for (const sel of ['#btnEditAddCam', '#editLayersList', '#editSrcVideo']) assert.equal(await K.visible(sel), false, 'sin teclas de más a la vista: ' + sel);
  assert.equal((await page.locator('#deckFlip').locator('xpath=..').locator('.hw-print').textContent()).trim().toUpperCase(), 'FONDO', 'la tecla del pupitre dice FONDO');
  assert.ok(e0.teclas <= 8, 'pocas teclas fuera de la hoja: ' + e0.teclas);
  await K.limpio('entrada');
  await K.shot('entrada');
  step('entrada vacía: FONDO abierto, barra con AÑADIR y DIBUJAR', { teclas: e0.teclas });

  // (a) una textura de FONDO y encima un dibujo
  const camara = await zona(page, [0.02, 0.02, 0.1, 0.06]);
  await K.tap(`#estudioFondo .es-fondo-t[data-tex-id="${texIds[0]}"]`, 'la textura PAPEL (fondo)');
  await page.waitForFunction(() => editSource.type === 'textura', null, { timeout: 5000 });
  await page.waitForTimeout(700);
  const ea0 = await K.estado(), la0 = await K.lienzo(), papel = await zona(page, [0.02, 0.02, 0.1, 0.06]);
  assert.equal(ea0.hoja, '', 'elegido el fondo, su hoja se va');
  assert.deepEqual(await K.pila(), [], 'el fondo no es una capa');
  assert.ok(Math.abs(papel.r - 0xd9) < 30 && Math.abs(papel.g - 0xc9) < 30 && Math.abs(papel.b - 0xa3) < 34, 'el lienzo enseña la textura de papel: ' + JSON.stringify({ camara, papel }));
  assert.ok(la0.h >= la0.vh * 0.6 || la0.w >= la0.vw - 4, 'con la hoja cerrada el lienzo es grande: ' + JSON.stringify(la0));
  assert.ok(await K.teclas() <= 8, 'pocas teclas a la vista: ' + await K.teclas());
  await K.limpio('fondo puesto');
  const barra0 = await K.box('#estudioBarra');
  await K.tap('#estudioDibujar', 'DIBUJAR');
  const ea = await K.estado(), la = await K.lienzo(), barra1 = await K.box('#estudioBarra');
  assert.ok(ea.dibujando && !ea.pleno, 'DIBUJAR dibuja sin pantalla completa: ' + JSON.stringify(ea));
  assert.equal((await page.locator('#estudioDibujar').textContent()).trim(), 'LISTO', 'DIBUJAR se vuelve LISTO, en el mismo sitio');
  assert.deepEqual([Math.round(barra1.y), Math.round(barra1.height)], [Math.round(barra0.y), Math.round(barra0.height)], 'la barra no se mueve al dibujar');
  assert.ok(la.share >= 0.5, 'dibujando, el lienzo es casi toda la pantalla: ' + JSON.stringify(la));
  assert.ok(await K.visible('.trazo-panel [data-tz="pincel"][data-v="neon"]') && await K.visible('#estudioDeshacer'), 'herramientas y deshacer a la vista');
  for (const sel of ['#shellTop', '#estudioSalir', '#estudioTira', '#estudioMas', '.trazo-panel [data-tz="fondo"]']) assert.equal(await K.visible(sel), false, 'dibujando, fuera: ' + sel);
  const tools = await K.box('#editHUD');
  assert.ok(la.bottom <= barra1.y + 1 && barra1.y + barra1.height <= tools.y + 1, 'el lienzo, la barra y las herramientas no se tapan: ' + JSON.stringify({ lienzo: la, barra: barra1, herramientas: tools.y }));
  await K.limpio('dibujando');
  await K.drag([await K.canvasPt(0.2, 0.25), await K.canvasPt(0.4, 0.4), await K.canvasPt(0.62, 0.22), await K.canvasPt(0.75, 0.45)], 'el trazo');
  const tid = await page.evaluate(() => editSteps.find(s => s.engine === 'trazo').params.id);
  assert.equal(await page.evaluate(i => flipTrazo.strokes(i).length, tid), 1, 'el dedo dibuja');
  await K.shot('a-dibujando');
  await K.tap('#estudioDibujar', 'LISTO');
  const ea2 = await K.estado();
  assert.ok(!ea2.pleno && !ea2.dibujando, 'LISTO deja de dibujar (una sola salida)');
  assert.ok(await K.visible('#estudioTira') && await K.visible('#deckShutter'), 'y vuelven la tira y el disparador');
  K.done('(a) textura de fondo y encima un dibujo', { lienzoDibujando: la.w + 'x' + la.h, share: la.share });

  // (b) etiqueta: añadir, texto, mover
  await K.tap('#estudioMas', 'AÑADIR');
  for (const id of ['btnEditAddTrazo', 'btnEditAddEtiqueta', 'btnEditAddTexto', 'btnEditAddVentana', 'btnEditAddIdentidad', 'btnEditAddCam'])
    assert.ok(await K.visible('#' + id + ' .es-carta'), 'cada cosa que se añade, con su miniatura y su nombre: ' + id);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#editHUD .edit-add-row .edit-add-btn:not([hidden]) span')].slice(0, 6).map(s => s.textContent)), ['DIBUJO', 'ETIQUETA', 'TEXTO', 'VENTANA', 'IDENTIDAD', 'FILTRO'], 'primero lo que se pone encima (IDENTIDAD también)');
  await K.limpio('hoja de añadir');
  await K.shot('b-anadir');
  await K.tap('#btnEditAddEtiqueta', 'ETIQUETA');
  let eb = await K.estado();
  const etq0 = await page.evaluate(() => { const s = editSteps.find(x => x.engine === 'etiqueta'); return { mesa: s.params.mesa, xf: s.xf }; });
  assert.equal(eb.obj && eb.obj.kind, 'etiqueta', 'la etiqueta nueva queda elegida');
  assert.equal(eb.hoja, '', 'sin hoja: el lienzo no se encoge');
  assert.ok(await page.evaluate(() => document.getElementById('estudioMarco').classList.contains('es-ver')), 'con su contorno y agarraderas');
  assert.ok(await K.visible('#estudioAcciones [data-ac="borrar"]') && await K.visible('#estudioAcciones [data-ac="texto"]'), 'y sus acciones pegadas: TEXTO, BORRAR');
  assert.equal(etq0.mesa, 'IMAGEN', 'llega como pegatina, sobre la imagen');
  await K.limpio('etiqueta elegida');
  await K.tap('#estudioAcciones [data-ac="texto"]', 'TEXTO (junto a la etiqueta)');
  assert.ok(await K.visible('#estudioTexto input[data-campo="nombre"]'), 'su texto se edita ahí mismo');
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
  // dos toques sobre el nombre siguen editando (el atajo)
  const [nfx, nfy] = await page.evaluate(() => { const st = editSteps.find(s => s.engine === 'etiqueta'), L = flipEtiqueta.layout(st.params.formato); return [L.nombre[0] + L.nombre[3] / 2, L.nombre[1] - L.nombre[2] * 0.3]; });
  const np = await K.etqPt(nfx, nfy);
  await K.doubleTapAt(np[0], np[1], 'dos toques (atajo)'); K.n -= 2; K.log.splice(-2);
  assert.ok(await K.visible('#estudioTexto input[data-campo="nombre"]'), 'dos toques también abren su texto');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await K.shot('b-etiqueta');
  K.done('(b) etiqueta: añadir, texto y mover', { xf: xf2 });

  // (c) un texto suelto: escribirlo ahí mismo y moverlo
  await K.tap('#estudioMas', 'AÑADIR');
  await K.tap('#btnEditAddTexto', 'TEXTO');
  assert.ok(await K.visible('#estudioTexto textarea[data-campo="t"]'), 'el texto nuevo abre su editor ahí mismo');
  await page.keyboard.type('Hola'); K.count('escribir');
  await K.tap('#estudioTexto [data-es-ac="listo"]', 'LISTO');   // (ticket 48: en un TEXTO, Intro hace renglón)
  await page.waitForTimeout(400);
  const tx0 = await page.evaluate(() => { const s = editSteps.find(x => x.engine === 'texto'); return s && { t: s.params.t, xf: s.xf }; });
  assert.ok(tx0 && tx0.t === 'Hola', 'el texto queda en su capa: ' + JSON.stringify(tx0));
  const blanco = await page.evaluate(() => { const c = editCanvas, x = c.getContext('2d', { willReadFrequently: true }), d = x.getImageData(Math.round(c.width * 0.35), Math.round(c.height * 0.45), Math.round(c.width * 0.3), Math.round(c.height * 0.1)).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) n++; return n; });
  assert.ok(blanco > 40, 'el texto se ve (blanco) en el centro: ' + blanco);
  const t0 = await K.txtPt();
  await K.drag([t0, [t0[0] - 20, t0[1] + 40], [t0[0] - 30, t0[1] + 80]], 'arrastrar el texto');
  const tx1 = await page.evaluate(() => editSteps.find(x => x.engine === 'texto').xf);
  assert.ok(tx1.y > tx0.xf.y + 0.05, 'arrastrar el texto lo mueve: ' + JSON.stringify({ antes: tx0.xf, ahora: tx1 }));
  await K.limpio('texto elegido');
  await K.shot('c-texto');
  K.done('(c) un texto suelto', { xf: tx1 });

  // (d) la cámara dentro de una ventana
  await K.tap('#cartelRiel [data-cartel="salir"]', 'CAPAS');
  await K.tap('#estudioTira [data-es="fuente"]', 'FONDO (miniatura)');
  assert.equal((await K.estado()).hoja, 'fondo', 'la miniatura FONDO abre su hoja');
  await K.limpio('hoja del fondo');
  await K.tap('#editSrcCam', 'CÁMARA');
  await page.waitForFunction(() => editSource.type === 'cam' && vid.videoWidth > 0, null, { timeout: 15000 });
  assert.equal((await K.estado()).hoja, '', 'elegido el fondo, su hoja se va');
  await K.tap('#estudioMas', 'AÑADIR');
  await K.tap('#btnEditAddVentana', 'VENTANA');
  await page.waitForTimeout(700);
  const ec = await K.estado();
  const win = await page.evaluate(() => { const last = editSteps[editSteps.length - 1]; return { engine: last.engine, fondo: last.params.fondo, center: FlipKit.stats(editCanvas, [0.45, 0.62, 0.1, 0.08]), corner: FlipKit.stats(editCanvas, [0, 0, 0.06, 0.04]) }; });
  assert.ok(win.engine === 'trazo' && win.fondo, 'VENTANA es una capa de dibujo con fondo negro: ' + JSON.stringify(win));
  assert.equal(ec.obj && ec.obj.kind, 'trazo', 'y su ventana queda elegida');
  assert.ok(win.corner.r + win.corner.g + win.corner.b < 30, 'fuera de la ventana, negro: ' + JSON.stringify(win));
  assert.equal(await page.evaluate(() => document.querySelector('#estudioTira .es-tile[data-i="3"] span').textContent), 'VENTANA', 'en la tira se llama VENTANA');
  const vid0 = await page.evaluate(() => { const s = editSteps[editSteps.length - 1]; return flipTrazo.strokes(s.params.id)[0]; });
  const w0 = await K.canvasPt(0.5, 0.5);
  await K.drag([w0, [w0[0] - 30, w0[1] + 20], [w0[0] - 50, w0[1] + 40]], 'mover la ventana');
  const vid1 = await page.evaluate(() => { const s = editSteps[editSteps.length - 1]; return flipTrazo.strokes(s.params.id)[0]; });
  assert.ok(vid1.dx < vid0.dx - 0.05 && vid1.dy > vid0.dy + 0.03, 'arrastrar mueve la ventana: ' + JSON.stringify([vid0.dx, vid1.dx]));
  await K.shot('d-ventana');
  K.done('(d) la cámara dentro de una ventana');

  // (e) reordenar, ocultar y borrar; borrar UN trazo
  assert.deepEqual(await K.pila(), ['trazo', 'etiqueta', 'texto', 'trazo'], 'pila antes de ordenar');
  await K.tap('#estudioTira .es-tile[data-i="3"]', 'la miniatura de VENTANA');
  assert.equal((await K.estado()).hoja, 'capa', 'tocar una miniatura abre su hoja');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#editLayersList .edit-layer-row.es-elegida button')].filter(b => b.offsetParent).map(b => b.textContent.trim() || b.getAttribute('aria-label').split(' (')[0])), ['Se ve', '◀ ATRÁS', 'ADELANTE ▶', 'BORRAR'], 'sus teclas dicen lo que hacen');
  await K.limpio('hoja de la capa');
  await K.tap('#editLayersList .es-elegida [data-act="up"]', '◀ ATRÁS');
  assert.deepEqual(await page.evaluate(() => editSteps.map(s => s.engine + (s.engine === 'trazo' && s.params.fondo ? '(ventana)' : ''))), ['trazo', 'etiqueta', 'trazo(ventana)', 'texto'], '◀ ATRÁS la manda debajo de la de antes');
  // arrastrar la miniatura también ordena (la ventana, otra vez arriba del todo)
  K.reset();
  const t2 = await K.box('#estudioTira .es-tile[data-i="2"]'), t3 = await K.box('#estudioTira .es-tile[data-i="3"]');
  await K.drag([[t2.x + t2.width / 2, t2.y + 20], [t2.x + t2.width / 2 + 30, t2.y + 22], [t3.x + t3.width / 2, t3.y + 22]], 'arrastrar la miniatura');
  assert.deepEqual(await page.evaluate(() => editSteps.map(s => s.engine + (s.engine === 'trazo' && s.params.fondo ? '(ventana)' : ''))), ['trazo', 'etiqueta', 'texto', 'trazo(ventana)'], 'arrastrar una miniatura la reordena');
  K.reset();
  await K.tap('#estudioTira .es-tile[data-i="1"]', 'la miniatura de ETIQUETA');
  assert.equal(await page.locator('#editLayersList [data-act="bypass"][data-i="1"]').getAttribute('aria-pressed'), 'true', 'el estado como ficha (se ve)');
  await K.tap('#editLayersList [data-act="bypass"][data-i="1"]', 'ocultar (ojo)');
  assert.deepEqual(await K.pila(), ['trazo', 'etiqueta·off', 'texto', 'trazo'], 'oculta');
  await K.tap('#editLayersList [data-act="remove"][data-i="1"]', 'BORRAR');
  assert.deepEqual(await K.pila(), ['trazo', 'texto', 'trazo'], 'borrada');
  await K.shot('e-borrada');
  K.done('(e) reordenar, ocultar y borrar');
  // borrar UN trazo: tocarlo y BORRAR (junto a él): se va ese trazo, el dibujo se queda
  await page.evaluate(() => flipEstudio.elegir(null));
  // (abajo, fuera de la ventana: lo de encima es lo que se toca)
  await page.evaluate(i => { flipTrazo.add(i, { b: 'neon', c: 3, z: 3, p: [-0.42, 0.76, -0.3, 0.8, -0.18, 0.76] }); window._editTrazoRefresh(); }, tid);
  await page.waitForTimeout(300);
  K.reset();
  const sp = await K.trazoPt(tid, 1);
  await K.tapAt(sp[0], sp[1], 'tocar el trazo');
  const sid1 = await page.evaluate(i => flipTrazo.strokes(i)[1].id, tid);
  assert.deepEqual((await K.estado()).obj, { kind: 'trazo', sid: sid1 }, 'ese trazo queda elegido');
  await K.limpio('trazo elegido');
  await K.tap('#estudioAcciones [data-ac="borrar"]', 'BORRAR (junto al trazo)');
  assert.equal(await page.evaluate(i => flipTrazo.strokes(i).length, tid), 1, 'se va ese trazo, el otro se queda');
  assert.ok(await page.evaluate(i => editSteps.some(s => s.params && s.params.id === i), tid), 'y la capa del dibujo sigue');
  K.done('(e2) borrar un trazo');

  // (f) deshacer el error (y rehacer)
  await K.tap('#estudioDeshacer', 'DESHACER');
  assert.equal(await page.evaluate(i => flipTrazo.strokes(i).length, tid), 2, 'DESHACER devuelve el trazo');
  K.reset();
  await K.tap('#estudioDeshacer', 'DESHACER'); await K.tap('#estudioDeshacer', 'DESHACER');
  const back = await page.evaluate(() => { const s = editSteps.find(x => x.engine === 'etiqueta'); return s && { nombre: s.params.nombre, on: s.on, xf: s.xf }; });
  assert.ok(back && back.nombre === 'Flip' && back.on === false, 'DESHACER devuelve la etiqueta, con su texto: ' + JSON.stringify(back));
  assert.deepEqual(back.xf, xf2, 'y en su sitio');
  await K.shot('f-deshecho');
  K.reset();
  await K.tap('#estudioRehacer', 'REHACER');
  assert.deepEqual(await K.pila(), ['trazo', 'texto', 'trazo'], 'REHACER la vuelve a quitar');
  await K.tap('#estudioDeshacer', 'DESHACER'); await K.tap('#estudioDeshacer', 'DESHACER');
  assert.deepEqual(await K.pila(), ['trazo', 'etiqueta', 'texto', 'trazo'], 'y otra vez atrás, a la vista');
  // borrar la capa del dibujo y deshacer: vuelve con sus trazos
  await K.tap('#estudioTira .es-tile[data-i="0"]', 'la miniatura de DIBUJO');
  assert.equal((await K.estado()).dibujando, false, 'tocar la miniatura del dibujo elige, no manda a dibujar');
  assert.ok(await K.visible('#editLayersList .es-extra.es-elegida [data-act="trazotoggle"]'), 'su hoja ofrece DIBUJAR');
  await K.limpio('hoja del dibujo');
  const nTrazos = await page.evaluate(i => flipTrazo.strokes(i).length, tid);
  await K.tap('#editLayersList [data-act="remove"][data-i="0"]', 'BORRAR');
  assert.ok(!(await page.evaluate(i => editSteps.some(s => s.params && s.params.id === i), tid)), 'la capa del dibujo se fue');
  await K.tap('#estudioDeshacer', 'DESHACER');
  assert.ok(nTrazos >= 1 && await page.evaluate(i => editSteps.some(s => s.params && s.params.id === i) && flipTrazo.strokes(i).length, tid) === nTrazos, 'DESHACER la devuelve con sus trazos (' + nTrazos + ')');
  K.reset();
  step('deshacer y rehacer de ida y vuelta; una capa de dibujo borrada vuelve con sus trazos');

  // (g) foto y video
  await page.evaluate(() => { flipEstudio.elegir(null); });
  const photo = await look(page, await download(page, () => K.tap('#deckShutter', 'disparar'), 'telefono-foto'));
  assert.deepEqual([photo.w, photo.h], [photo.want.w, photo.want.h], 'la foto sale a la medida de la fuente');
  assert.ok(photo.corr > 0.8, 'la foto es la vista (sin contorno ni teclas): ' + photo.corr);
  await K.tap('#deckModeSwitch', 'VIDEO');
  await K.tap('#deckShutter', 'grabar');
  await page.waitForFunction(() => _editRecDims && editCanvas.width === _editRecDims.w, null, { timeout: 10000 });
  await page.waitForTimeout(1200);
  await K.shot('g-grabando');
  await page.waitForTimeout(1000);
  const clip = await download(page, () => K.tap('#deckShutter', 'parar'), 'telefono-video');
  const info = probe(clip), v = info.streams.find(s => s.codec_type === 'video');
  assert.ok(v && +v.nb_read_frames > 10, 'el video sale con cuadros: ' + JSON.stringify(v));
  await page.waitForFunction(() => !_editRecDims, null, { timeout: 10000 });
  K.done('(g) foto y video', { foto: photo.w + 'x' + photo.h, video: v.width + 'x' + v.height + ' · ' + v.nb_read_frames + ' cuadros' });
  if (CHROME) await page.locator('#deckModeSwitch').tap(); else await page.locator('#deckModeSwitch').dispatchEvent('click');

  // (h) volver al día siguiente: con una foto de fondo (desde la tecla FONDO del pupitre), recargar
  await page.locator('#deckFlip').click();
  assert.equal((await K.estado()).hoja, 'fondo', 'la tecla FONDO del pupitre abre la misma hoja');
  const [ch2] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#editSrcPhoto').click()]);
  await ch2.setFiles(FOTO);
  await page.waitForFunction(() => editSource.type === 'photo' && _editPhotoImg, null, { timeout: 15000 });
  await page.waitForTimeout(900);
  const before = await page.evaluate(i => ({ pila: editSteps.map(s => s.engine), xf: (editSteps.find(s => s.engine === 'etiqueta') || {}).xf, texto: (editSteps.find(s => s.engine === 'texto') || {}).params, trazos: flipTrazo.strokes(i).length }), tid);
  await page.evaluate(() => { flipTrazo.saveNow(); saveSettings(); });
  await page.waitForTimeout(400);
  await page.reload();
  K.reset();
  K.count('abrir FLIP'); await boot(page);
  K.count('tecla de módulo'); K.count('ESTUDIO');
  await enterEstudio(page, K);
  await page.waitForFunction(() => editSource.type === 'photo' && _editPhotoImg, null, { timeout: 15000 });
  await page.waitForTimeout(600);
  const after = await page.evaluate(i => ({ pila: editSteps.map(s => s.engine), xf: (editSteps.find(s => s.engine === 'etiqueta') || {}).xf, texto: (editSteps.find(s => s.engine === 'texto') || {}).params, trazos: flipTrazo.strokes(i).length, ratio: +(editCanvas.width / editCanvas.height).toFixed(2) }), tid);
  assert.deepEqual(after.pila, before.pila, 'vuelve la pila');
  assert.deepEqual(after.xf, before.xf, 'la etiqueta en su sitio');
  assert.deepEqual(after.texto, before.texto, 'el texto suelto');
  assert.equal(after.trazos, before.trazos, 'los trazos');
  assert.ok(Math.abs(after.ratio - 0.75) < 0.02, 'y la foto de fondo (3:4), sin buscarla otra vez: ' + after.ratio);
  assert.equal((await K.estado()).hoja, '', 'con algo hecho, al volver no se abre ninguna hoja');
  await K.limpio('vuelta');
  await K.shot('h-vuelta');
  K.done('(h) volver y encontrarlo', after);
  // costo de lo que añade ESTUDIO al tacto (miniaturas de la tira)
  await page.evaluate(() => flipEstudio.costoCero());
  await page.waitForTimeout(2500);
  const costo = await page.evaluate(() => flipEstudio.costo());
  step('costo de la tira (cuatro veces por segundo)', costo);
  assert.deepEqual(errors, [], 'sin errores de página');
  await context.close();
  return costo;
}

// ═══════════════════ LO QUE GUARDÓ LA v136 (un teléfono de verdad) ═══════════════════
async function deLaV136(browser) {
  const { context, page, errors } = await openFlip(browser, { boot: false, ...telefonoCtx(), ...(CHROME ? { sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 } } : {}) });
  // lo que había en su teléfono: fuente WMP, un dibujo con FONDO NEGRO (15 trazos) y dos TEXTURA en relieve
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('flipSettings') || '{}');
    s.editPipeline = { source: { type: 'wmp' }, steps: [{ engine: 'trazo', on: true, params: { id: 'tandy', fondo: true } }, { engine: 'textura', on: true, params: { id: 1, modo: 'relieve', escala: 'media', fuerza: 98 } }, { engine: 'textura', on: true, params: { id: 2, modo: 'relieve', escala: 'media', fuerza: 80 } }] };
    localStorage.setItem('flipSettings', JSON.stringify(s));
    const tz = {}; tz.tandy = Array.from({ length: 15 }, (_, k) => ({ b: 'neon', f: 0, c: k % 10, z: 3, s: k + 1, d: [0, 0], p: [-3000 + k * 400, -2000, -2600 + k * 400, -1000, -2200 + k * 400, -1800] }));
    localStorage.setItem('flip.trazo', JSON.stringify({ v: 1, layers: tz }));
  });
  await page.reload();
  await boot(page);
  const K = kit(page, false);
  await sembrar(page);
  await enterEstudio(page, K);
  const abierto = await page.evaluate(() => ({ fuente: editSource.type, pila: editSteps.map(s => s.engine + (s.params && s.params.modo ? ':' + s.params.modo : '') + (s.params && s.params.fondo ? ':fondo-negro' : '')), trazos: flipTrazo.strokes('tandy').length }));
  assert.deepEqual(abierto, { fuente: 'wmp', pila: ['trazo:fondo-negro', 'textura:relieve', 'textura:relieve'], trazos: 15 }, 'lo de la v136 abre igual: ' + JSON.stringify(abierto));
  assert.equal((await K.estado()).hoja, '', 'con capas, no se abre ninguna hoja sola');
  await K.tap('#estudioTira .es-tile[data-i="0"]', 'la miniatura de su DIBUJO');
  assert.equal(await page.locator('#editLayersList .es-extra.es-elegida [data-es-ac="fondonegro"]').getAttribute('aria-pressed'), 'true', 'su FONDO NEGRO se ve como ficha en la hoja del dibujo');
  await K.limpio('v136: hoja de su dibujo');
  await K.tap('#estudioTira .es-tile[data-i="1"]', 'la miniatura de su TEXTURA');
  assert.ok(await K.visible('#editLayersList .es-extra.es-elegida [data-es-ac="usarfondo"]'), 'su TEXTURA ofrece USAR DE FONDO');
  await K.shot('v136-textura');
  await K.tap('#estudioTira [data-es="fuente"]', 'FONDO');
  await K.tap('#estudioFondo .es-fondo-t[data-tex-id="1"]', 'la textura de papel');
  await page.waitForTimeout(800);
  const ahora = await page.evaluate(() => ({ fuente: editSource, fondoNegro: editSteps[0].params.fondo, papel: FlipKit.stats(editCanvas, [0.02, 0.6, 0.08, 0.06]) }));
  assert.ok(ahora.fuente.type === 'textura' && ahora.fuente.id === 1 && ahora.fondoNegro === false, 'el fondo nuevo quita el FONDO NEGRO del dibujo (que lo taparía): ' + JSON.stringify(ahora));
  assert.ok(ahora.papel.r + ahora.papel.g + ahora.papel.b > 300, 'y la textura se ve detrás del dibujo: ' + JSON.stringify(ahora.papel));
  await K.shot('v136-fondo-nuevo');
  await K.tap('#estudioDeshacer', 'DESHACER');
  const deshecho = await page.evaluate(() => ({ fuente: editSource.type, fondoNegro: editSteps[0].params.fondo }));
  assert.deepEqual(deshecho, { fuente: 'wmp', fondoNegro: true }, 'DESHACER lo devuelve todo junto');
  await K.tap('#estudioRehacer', 'REHACER');
  await page.evaluate(() => { flipTrazo.saveNow(); saveSettings(); });
  await page.reload(); await boot(page); await enterEstudio(page, K);
  await page.waitForTimeout(800);
  const vuelta = await page.evaluate(() => ({ fuente: editSource, pila: editSteps.length, trazos: flipTrazo.strokes('tandy').length, papel: FlipKit.stats(editCanvas, [0.02, 0.6, 0.08, 0.06]) }));
  assert.ok(vuelta.fuente.type === 'textura' && vuelta.fuente.id === 1 && vuelta.pila === 3 && vuelta.trazos === 15 && vuelta.papel.r + vuelta.papel.g + vuelta.papel.b > 300, 'el fondo de textura vuelve al recargar: ' + JSON.stringify(vuelta));
  assert.deepEqual(errors, [], 'sin errores de página');
  step('lo guardado por la v136 abre igual; el fondo de textura se pone, se deshace y vuelve', { abierto, vuelta: vuelta.fuente });
  await context.close();
}

// ════════════════════════════════ COMPUTADORA ════════════════════════════════
async function computadora(browser) {
  const { context, page, errors } = await openFlip(browser, { desktop: true, boot: false, ...(CHROME ? { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } } : {}) });
  await boot(page);
  const K = kit(page, true); K.desk = true;
  const texIds = await sembrar(page);
  await enterEstudio(page, K);
  const e0 = await K.estado();
  assert.equal(e0.movil, false, 'la computadora conserva su disposición');
  for (const sel of ['#editSrcPhoto', '#editSrcCam', `#estudioFondo .es-fondo-t[data-tex-id="${texIds[1]}"]`, '#estudioFondo .es-fondo-c[data-color]', '#btnEditAddCam', '#btnEditAddTrazo', '#btnEditAddEtiqueta', '#btnEditAddTexto', '#btnEditAddVentana', '#estudioDibujar', '#estudioDeshacer'])
    assert.ok(await K.visible(sel), 'a un clic: ' + sel);
  await K.limpio('computadora: entrada');
  await K.shot('entrada');
  // (a) fondo de textura (un clic) y encima un dibujo
  await K.tap(`#estudioFondo .es-fondo-t[data-tex-id="${texIds[1]}"]`, 'la textura TELA (fondo)');
  await page.waitForFunction(() => editSource.type === 'textura', null, { timeout: 5000 });
  await K.tap('#estudioDibujar', 'DIBUJAR');
  const la = await K.lienzo();
  assert.ok(la.share >= 0.25 && la.h >= 520, 'dibujando, el lienzo sigue grande: ' + JSON.stringify(la));
  await K.drag([await K.canvasPt(0.2, 0.25), await K.canvasPt(0.45, 0.4), await K.canvasPt(0.7, 0.3)], 'el trazo');
  const tid = await page.evaluate(() => editSteps.find(s => s.engine === 'trazo').params.id);
  assert.equal(await page.evaluate(i => flipTrazo.strokes(i).length, tid), 1, 'el ratón dibuja');
  assert.ok(await page.evaluate(() => !!document.querySelector('#editLayersList .edit-layer-row .es-fila-mini')), 'cada fila de capa con su miniatura');
  await K.limpio('computadora: dibujando');
  await K.shot('a-dibujo');
  await K.tap('#estudioDibujar', 'LISTO');
  K.done('(a) textura de fondo y encima un dibujo', { lienzo: la.w + 'x' + la.h });
  // (b)
  await K.tap('#btnEditAddEtiqueta', '+ ETIQUETA');
  assert.ok(await K.visible('#estudioAcciones [data-ac="texto"]'), 'elegida, con sus acciones');
  const [nfx, nfy] = await page.evaluate(() => { const st = editSteps.find(s => s.engine === 'etiqueta'), L = flipEtiqueta.layout(st.params.formato); return [L.nombre[0] + L.nombre[3] / 2, L.nombre[1] - L.nombre[2] * 0.3]; });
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
  // (c) texto suelto
  await K.tap('#btnEditAddTexto', '+ TEXTO');
  assert.ok(await K.visible('#estudioTexto textarea[data-campo="t"]'), 'el texto nuevo, con su editor');
  await page.keyboard.type('Hola'); K.count('escribir'); await K.tap('#estudioTexto [data-es-ac="listo"]', 'LISTO');   // (ticket 48: Intro hace renglón)
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => (editSteps.find(s => s.engine === 'texto') || {}).params.t), 'Hola', 'el texto llega a su capa');
  K.done('(c) un texto suelto');
  // la lista de capas va de arriba abajo, como se ve
  const orden = await page.evaluate(() => [...document.querySelectorAll('#editLayersList > .edit-layer-row .edit-layer-name')].map(n => n.textContent));
  assert.deepEqual(orden, ['TEXTO', 'ETIQUETA', 'DIBUJO'], 'arriba la de encima: ' + JSON.stringify(orden));
  // (d) con las teclas de siempre
  await K.tap('#editSrcCam', 'CÁMARA');
  await page.waitForFunction(() => editSource.type === 'cam' && vid.videoWidth > 0, null, { timeout: 15000 });
  await K.tap('#btnEditAddVentana', '+ VENTANA');
  await page.waitForTimeout(600);
  const win = await page.evaluate(() => ({ corner: FlipKit.stats(editCanvas, [0, 0, 0.05, 0.05]) }));
  assert.ok(win.corner.r + win.corner.g + win.corner.b < 30, 'fuera de la ventana, negro: ' + JSON.stringify(win));
  K.done('(d) la cámara dentro de una ventana');
  // (e) ▲ ▼ (▲ la sube: adelante), el ojo y la papelera
  await K.tap('#editLayersList [data-act="down"][data-i="1"]', '▲ (etiqueta, adelante)');
  assert.deepEqual(await K.pila(), ['trazo', 'texto', 'etiqueta', 'trazo'], '▲ la manda adelante');
  assert.equal((await page.locator('#editLayersList [data-act="down"][data-i="1"]').textContent()).trim(), '▲', '▲ es adelante');
  await K.tap('#editLayersList [data-act="bypass"][data-i="2"]', 'ojo');
  await K.tap('#editLayersList [data-act="remove"][data-i="2"]', 'papelera');
  assert.deepEqual(await K.pila(), ['trazo', 'texto', 'trazo'], 'oculta y borrada');
  K.done('(e) reordenar, ocultar y borrar');
  // (f)
  await page.keyboard.press('Control+z'); K.count('Ctrl+Z'); await page.waitForTimeout(200);
  assert.deepEqual(await K.pila(), ['trazo', 'texto', 'etiqueta·off', 'trazo'], 'Ctrl+Z la devuelve');
  assert.ok(await K.visible('#estudioDeshacer'), 'y DESHACER a la vista bajo el lienzo');
  K.done('(f) deshacer el error');
  // pantalla completa también aquí
  await page.locator('#estudioPleno').click();
  // (el lienzo toma su medida nueva en el cuadro siguiente del bucle de CAPAS: con la Mac cargada, puede tardar)
  await page.waitForFunction(() => { const r = editCanvas.getBoundingClientRect(); return r.height >= innerHeight - 4 || r.width >= innerWidth - 4; }, null, { timeout: 3000 }).catch(() => {});
  const lp = await K.lienzo();
  assert.ok((await K.estado()).pleno && (lp.h >= lp.vh - 4 || lp.w >= lp.vw - 4), 'pantalla completa: el lienzo a todo lo alto o lo ancho ' + JSON.stringify(lp));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  assert.equal((await K.estado()).pleno, false, 'Esc sale');
  // (g)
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
  K.done('(g) foto y video');
  await page.locator('#deckModeSwitch').click();
  // (h) un fondo de color (un clic) y volver
  await K.tap('#estudioFondo .es-fondo-c[data-color="#efe6d2"]', 'color papel');
  await page.waitForTimeout(300);
  const papel = await page.evaluate(() => FlipKit.stats(_editSrcCanvas, [0, 0, 1, 1]));   // (el fondo: encima hay una VENTANA con su negro)
  assert.ok(Math.abs(papel.r - 0xef) < 12 && Math.abs(papel.g - 0xe6) < 12 && Math.abs(papel.b - 0xd2) < 12, 'el fondo de color liso: ' + JSON.stringify(papel));
  await page.evaluate(() => { flipTrazo.saveNow(); saveSettings(); });
  await page.reload();
  K.count('abrir FLIP'); await boot(page);
  K.count('tecla de módulo'); K.count('ESTUDIO');
  await enterEstudio(page, K);
  assert.deepEqual(await K.pila(), ['trazo', 'texto', 'etiqueta·off', 'trazo'], 'vuelve la pila');
  assert.deepEqual(await page.evaluate(() => editSource), { type: 'color', color: '#efe6d2' }, 'y su fondo de color');
  K.done('(h) volver y encontrarlo');
  assert.deepEqual(errors, [], 'sin errores de página');
  await context.close();
}

(async () => {
  const browser = await launch();
  const costo = await telefono(browser);
  await deLaV136(browser);
  await computadora(browser);
  if (evid) fs.writeFileSync(path.join(evid, 'toques-' + ENGINE + (ALTO ? '-' + ALTO : '') + '.json'), JSON.stringify({ toques, costo }, null, 1));
  await browser.close();
  console.log('estudio-tacto ' + ENGINE + ': todo en orden · ' + out);
})().catch(error => { console.error(error); process.exit(1); });
