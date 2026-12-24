// IDENTIDAD en CAPAS (docs/identidad-capa.js): la pieza de un proyecto de ESTUDIO · IDENTIDAD como una capa más.
// En el teléfono (Pixel emulado, toques de verdad):
//   1 · el motor de IDENTIDAD carga en la app sin errores de página ni de consola
//   2 · AÑADIR › IDENTIDAD pone la capa con la última pieza y la tira de proyectos; tocar otra la cambia
//   3 · la capa pinta la pieza en el lienzo de CAPAS; sin fondo deja ver lo de abajo; la pieza que se mueve, se mueve
//   4 · se mueve con un dedo y se escala con dos, sobre el visor
//   5 · un color desde su panel cambia el píxel y queda en el proyecto; DESHACER lo devuelve
//   6 · la foto y el video de CAPAS la llevan; un filtro encima la altera
//   7 · al recargar vuelve; con su proyecto borrado queda vacía, con aviso y sin errores
//   8 · «ABRIR EN CAPAS» desde la página de IDENTIDAD (abierta en ese proyecto) aterriza con su capa puesta
//   9 · NUEVA desde una palabra; su texto, su letra y su acomodo se editan en la capa y quedan en el proyecto
//   FLIP_URL=http://127.0.0.1:8760 node tests/identidad-capa.cjs [carpeta]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip, openModule, entraCapas, URL } = require('./lib/harness.cjs');

const out = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flip-identidad-capa-')));
fs.mkdirSync(out, { recursive: true });
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const VERDE = '#2f9457', OXIDO = '#e7442c', AGUA = '#00ffcc';

async function main() {
  const browser = await launch();
  const consola = [];
  try {
    const { page, errors } = await openFlip(browser, {
      sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 },
      setupContext: ctx => ctx.addInitScript(() => { try { localStorage.setItem('flip.primera.vista', '1'); localStorage.setItem('flip.entrada.vista', '1'); } catch (_) {} }),
    });
    page.on('console', m => { if (m.type() === 'error' && m.location().url !== 'https://static.cloudflareinsights.com/beacon.min.js') consola.push(m.text().slice(0, 240)); });
    let cdp = null;
    const toca = async (sel, quien) => {
      const l = page.locator(sel).first();
      assert.ok(await l.isVisible(), 'a la vista para tocarla: ' + (quien || sel));
      await l.scrollIntoViewIfNeeded();   // (en una tira que se desliza, primero se desliza)
      const b = await l.boundingBox();
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      await page.waitForTimeout(350);
    };
    const toque = async (pts, ids) => {   // dedos por CDP: pts = [[x, y], …] por cuadro
      cdp = cdp || await page.context().newCDPSession(page);
      const tp = p => p.map((q, k) => ({ x: q[0], y: q[1], id: ids[k] }));
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(pts[0]).slice(0, 1) });
      if (pts[0].length > 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(pts[0]) });
      for (const p of pts.slice(1)) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(p) }); await page.waitForTimeout(16); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(300);
    };
    const entra = async () => {
      await entraCapas(page);   // (estudio-uno: CAPAS sin tecla en MODOS; se entra por programa)
      await page.waitForFunction(() => activeTab === 'edit' && editRunning && window.flipEstudio && window.flipIdentidad, null, { timeout: 15000 });
      await page.waitForTimeout(600);
    };
    const arranca = async () => {
      await page.locator('#btnSplashOriginal').click();
      await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
      await entra();
    };
    // La caja de la capa IDENTIDAD en la pantalla (px CSS) y en fracciones del lienzo.
    const caja = () => page.evaluate(() => {
      const st = editSteps.find(s => s.engine === 'identidad'), W = editCanvas.width, H = editCanvas.height, c = flipIdentidad.caja(st, W, H);
      if (!c) return null;
      const r = editCanvas.getBoundingClientRect(), k = r.width / W;
      return { x: r.left + c.cx * k, y: r.top + c.cy * k, w: c.w * k, h: c.h * k, f: [(c.cx - c.w / 2) / W, (c.cy - c.h / 2) / H, c.w / W, c.h / H], cssW: r.width, cssH: r.height };
    });
    // Qué parte de una zona (fracciones) de un lienzo tiene un color (con tolerancia por canal).
    const FRACCION = `(c, f, hex, tol) => {
      const x = c.getContext('2d'), W = c.width, H = c.height, x0 = Math.max(0, Math.round(f[0] * W)), y0 = Math.max(0, Math.round(f[1] * H));
      const w = Math.min(W - x0, Math.round(f[2] * W)), h = Math.min(H - y0, Math.round(f[3] * H)), px = x.getImageData(x0, y0, w, h).data;
      const n = parseInt(hex.slice(1), 16), rgb = [n >> 16 & 255, n >> 8 & 255, n & 255]; let si = 0, todos = 0;
      for (let i = 0; i < px.length; i += 16) { todos++; if (Math.abs(px[i] - rgb[0]) <= tol && Math.abs(px[i + 1] - rgb[1]) <= tol && Math.abs(px[i + 2] - rgb[2]) <= tol) si++; }
      return +(si / todos).toFixed(3);
    }`;
    const fraccion = (f, hex, tol = 40) => page.evaluate(([F, f, hex, tol]) => (0, eval)(F)(editCanvas, f, hex, tol), [FRACCION, f, hex, tol]);
    // Esperar algo; si no llega, decir cómo estaba todo.
    const espera = async (fn, arg, timeout = 8000) => {
      try { await page.waitForFunction(fn, arg, { timeout, polling: 200 }); }
      catch (error) {
        const como = await page.evaluate(() => ({ pila: typeof editSteps !== 'undefined' && editSteps.map(s => s.engine + ':' + JSON.stringify(s.params || {})), idn: window.flipIdentidad && flipIdentidad.estado(), estudio: window.flipEstudio && flipEstudio.estado(), panel: !!document.querySelector('.idn-panel') })).catch(() => null);
        throw new Error(error.message.split('\n')[0] + ' · ' + JSON.stringify(como));
      }
    };
    const pila = () => page.evaluate(() => editSteps.map(s => s.engine + (s.engine === 'identidad' ? ':' + s.params.id : '')));

    // 1 · el motor carga, y tres proyectos sembrados (A: quieta, en ÓXIDO y con aire; B: se mueve, con efecto; C)
    await entra();
    const ids = await page.evaluate(async () => {
      await flipIdentidad.cargaMotor();
      const hechos = [];
      for (const [w, i, ajuste] of [['MAREA', 2, { layout: 7, pal: 0, motion: 0, effect: 0, finish: 0 }], ['NOCHE · 9 DIC · FORO LUZ', 1, { motion: 2, effect: 3 }], ['SALÓN 44', 5, { motion: 0 }]]) {
        const doc = Dibujo.propuesta(w, i); Object.assign(doc.style, ajuste); Dibujo.arrange(doc);
        const ahora = Date.now() + hechos.length * 10;
        const p = { id: flipProyectos.nuevoId(), v: 1, nombre: w, nombrado: false, creado: ahora, cambiado: ahora, doc, fotoId: null, word: w, meta: null, pick: i, versions: [], pos: 0,
          sheet: false, aux: null, uiCategory: null, ui: null, pasado: [], futuro: [], mini: null };
        const c = document.createElement('canvas'); c.width = 280; c.height = 350; Dibujo.draw(c, doc, null, 0); p.mini = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8)); c.width = 0;
        await flipProyectos.guarda(p); hechos.push(p.id);
      }
      _editPonFuente({ type: 'color', color: '#2f9457' });   // (un fondo de un solo color: se ve qué tapa la pieza)
      return hechos;
    });
    const [A, B, C] = ids;
    await page.waitForTimeout(400);
    assert.deepEqual(errors, [], 'sin errores de página al cargar el motor de IDENTIDAD');
    assert.deepEqual(consola, [], 'sin errores de consola al cargar el motor de IDENTIDAD');
    assert.ok(await page.evaluate(() => typeof Dibujo === 'object' && typeof Entrada === 'object' && typeof Colores === 'object' && !!window.flipEfectos && !!window.flipGraficos), 'los módulos de IDENTIDAD están en la app');
    step('el motor de IDENTIDAD carga en la app sin errores', { proyectos: ids.length });

    // 2 · AÑADIR › IDENTIDAD (recargado: la lista de proyectos ya está)
    await page.reload();
    await arranca();
    await toca('#estudioMas', 'AÑADIR');
    await toca('#btnEditAddIdentidad', 'la carta IDENTIDAD');
    await espera(c => editSteps.some(s => s.engine === 'identidad' && s.params.id === c) && document.querySelector('.idn-panel .idn-mini'), C);
    const est2 = await page.evaluate(() => ({ hoja: flipEstudio.estado().hoja, sel: flipEstudio.estado().sel, minis: document.querySelectorAll('.idn-panel .idn-mini').length }));
    assert.equal(est2.hoja, 'capa', 'la capa llega con su hoja abierta');
    assert.equal(est2.minis, 3, 'la tira lleva los tres proyectos');
    await toca(`.idn-mini[data-v="${A}"]`, 'el proyecto A');
    await espera(a => editSteps.find(s => s.engine === 'identidad').params.id === a && flipIdentidad.caja(editSteps.find(s => s.engine === 'identidad'), editCanvas.width, editCanvas.height), A);
    await page.waitForTimeout(500);
    step('AÑADIR › IDENTIDAD pone la última pieza con su tira; tocar otra la cambia', est2);

    // 3 · pinta, sin fondo deja ver, y la que se mueve se mueve
    let b = await caja();
    const conFondo = { oxido: await fraccion(b.f, OXIDO), verde: await fraccion(b.f, VERDE) };
    assert.ok(conFondo.oxido > 0.4 && conFondo.verde < 0.05, 'con fondo la pieza tapa lo de abajo: ' + JSON.stringify(conFondo));
    await toca('.idn-panel [data-idn="fondo"]', 'FONDO');
    await espera(() => editSteps.find(s => s.engine === 'identidad').params.fondo === false);
    await page.waitForTimeout(400);
    const sinFondo = { oxido: await fraccion(b.f, OXIDO), verde: await fraccion(b.f, VERDE) };
    assert.ok(sinFondo.verde > 0.5 && sinFondo.oxido < 0.1, 'sin fondo se ve lo de abajo: ' + JSON.stringify(sinFondo));
    await toca('.idn-panel [data-idn="fondo"]', 'FONDO');
    const bucle = await page.evaluate(async b => {
      const src = document.createElement('canvas'); src.width = 360; src.height = 640; const s = src.getContext('2d'); s.fillStyle = '#2f9457'; s.fillRect(0, 0, 360, 640);
      const c = document.createElement('canvas'); c.width = 360; c.height = 640; const x = c.getContext('2d'), params = { id: b, x: 0, y: 0, escala: 0.8, fondo: true };
      FLIP_STEP_ENGINES.identidad.renderStep(src, x, params, null, 0);
      for (let n = 0; n < 60 && !flipIdentidad.estado().proyectos.some(p => p.id === b && p.estado === 'listo'); n++) await new Promise(r => setTimeout(r, 100));
      const firma = t => { FLIP_STEP_ENGINES.identidad.renderStep(src, x, params, null, t); return x.getImageData(0, 0, 360, 640).data.slice(); };
      const a0 = firma(0), a1 = firma(700), a2 = firma(4000);
      let dif = 0, igual = 0; for (let i = 0; i < a0.length; i += 4) { if (Math.abs(a0[i] - a1[i]) + Math.abs(a0[i + 1] - a1[i + 1]) > 30) dif++; if (Math.abs(a0[i] - a2[i]) + Math.abs(a0[i + 1] - a2[i + 1]) > 30) igual++; }
      c.width = src.width = 0;
      return { cambia: +(dif / (a0.length / 4)).toFixed(3), vuelta: +(igual / (a0.length / 4)).toFixed(4) };
    }, B);
    assert.ok(bucle.cambia > 0.01, 'la pieza que se mueve cambia con el reloj de CAPAS: ' + JSON.stringify(bucle));
    assert.ok(bucle.vuelta < 0.002, 'y cierra su bucle (4 s después, el mismo cuadro): ' + JSON.stringify(bucle));
    step('la capa pinta la pieza; sin fondo deja ver lo de abajo; la que se mueve, se mueve y cierra', { conFondo, sinFondo, bucle });

    // 4 · mover con un dedo, escalar con dos
    b = await caja();
    const p0 = await page.evaluate(() => Object.assign({}, editSteps.find(s => s.engine === 'identidad').params));
    const tramo = [[b.x, b.y]]; for (let s = 1; s <= 8; s++) tramo.push([b.x + 40 * s / 8, b.y + 30 * s / 8]);
    await toque(tramo.map(p => [p]), [1]);
    const p1 = await page.evaluate(() => Object.assign({}, editSteps.find(s => s.engine === 'identidad').params));
    const dx = (p1.x - p0.x) * b.cssW, dy = (p1.y - p0.y) * b.cssH;
    assert.ok(Math.abs(dx - 40) < 8 && Math.abs(dy - 30) < 8, 'un dedo la mueve 40 × 30: ' + dx.toFixed(1) + ' × ' + dy.toFixed(1));
    b = await caja();
    const pinza = []; for (let s = 0; s <= 8; s++) { const r = 30 + 30 * s / 8; pinza.push([[b.x - r, b.y], [b.x + r, b.y]]); }
    await toque(pinza, [1, 2]);
    const p2 = await page.evaluate(() => Object.assign({}, editSteps.find(s => s.engine === 'identidad').params));
    assert.ok(Math.abs(p2.escala / p1.escala - 2) < 0.35, 'dos dedos la escalan al doble: ' + p1.escala + ' → ' + p2.escala);
    step('se mueve con un dedo y se escala con dos', { mueve: [+dx.toFixed(1), +dy.toFixed(1)], escala: [p1.escala, +p2.escala.toFixed(3)] });

    // 5 · un color desde el panel (la tinta del fondo, por HEX): el píxel cambia, el proyecto lo guarda, DESHACER lo devuelve
    await page.evaluate(() => { const st = editSteps.find(s => s.engine === 'identidad'); st.params = Object.assign({}, st.params, { x: 0, y: 0, escala: 0.6 }); _editPersist(); });
    if (!(await page.locator('.idn-panel').isVisible())) await toca('#estudioTira .es-tile[data-i="0"]', 'la capa en la tira');
    await toca('.idn-panel [data-idn="pestana"][data-v="color"]', 'COLOR');
    await toca('.idn-panel [data-idn="tinta"][data-v="0"]', 'la tinta del fondo');
    await page.locator('.idn-panel .campo-hex').fill(AGUA);
    await page.locator('.idn-panel .campo-hex').evaluate(e => e.blur());
    await page.waitForTimeout(600);
    b = await caja();
    const agua = await fraccion(b.f, AGUA);
    assert.ok(agua > 0.4, 'el fondo de la pieza ya es el color nuevo: ' + agua);
    await page.waitForFunction(async a => (await flipProyectos.lee(a))?.doc?.paleta?.[0] === '#00ffcc', A, { timeout: 6000, polling: 300 });
    await toca('#estudioDeshacer', 'DESHACER');
    await page.waitForTimeout(600);
    const deshecho = { agua: await fraccion(b.f, AGUA), oxido: await fraccion(b.f, OXIDO), paleta: await page.evaluate(a => flipIdentidad.doc(a).paleta || null, A) };
    assert.ok(deshecho.agua < 0.05 && deshecho.oxido > 0.4, 'DESHACER devuelve el color: ' + JSON.stringify(deshecho));
    await page.waitForFunction(async a => (await flipProyectos.lee(a))?.doc?.paleta?.[0] !== '#00ffcc', A, { timeout: 6000, polling: 300 });
    step('un color desde el panel cambia el píxel, queda en el proyecto y DESHACER lo devuelve', { agua, deshecho });

    // 6 · la foto de CAPAS la lleva; un filtro encima la altera
    await page.evaluate(() => flipEstudio.elegir(null));
    await page.waitForTimeout(500);
    b = await caja();
    const [archivo] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), toca('#deckShutter', 'disparar')]);
    const fotoRuta = path.join(out, 'foto' + path.extname(archivo.suggestedFilename()));
    await archivo.saveAs(fotoRuta);
    const foto = await page.evaluate(async ([F, b64, f]) => {
      const bm = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/jpeg' }));
      const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0);
      const fr = (0, eval)(F);
      return { w: bm.width, h: bm.height, oxido: fr(c, f, '#e7442c', 45), verde: fr(c, f, '#2f9457', 40), fuera: fr(c, [0, 0, 1, 0.06], '#2f9457', 40) };
    }, [FRACCION, fs.readFileSync(fotoRuta).toString('base64'), b.f]);
    assert.ok(foto.oxido > 0.4 && foto.verde < 0.05 && foto.fuera > 0.8, 'la foto lleva la pieza donde se ve: ' + JSON.stringify(foto));
    // y el video: un cuadro de en medio, con la pieza en su sitio
    await toca('#deckModeSwitch', 'VIDEO');
    await toca('#deckShutter', 'grabar');
    await page.waitForFunction(() => _editRecDims && editCanvas.width === _editRecDims.w, null, { timeout: 10000 });
    await page.waitForTimeout(1500);
    const [clip] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), toca('#deckShutter', 'parar')]);
    const clipRuta = path.join(out, 'video' + path.extname(clip.suggestedFilename())), cuadroRuta = path.join(out, 'video-cuadro.png');
    await clip.saveAs(clipRuta);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-ss', '0.8', '-i', clipRuta, '-frames:v', '1', cuadroRuta]);
    await page.waitForFunction(() => !_editRecDims, null, { timeout: 10000 });
    await toca('#deckModeSwitch', 'FOTO');
    const cuadro = await page.evaluate(async ([F, b64, f]) => {
      const bm = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
      const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0);
      const fr = (0, eval)(F);
      return { w: bm.width, h: bm.height, oxido: fr(c, f, '#e7442c', 50), verde: fr(c, f, '#2f9457', 45) };
    }, [FRACCION, fs.readFileSync(cuadroRuta).toString('base64'), b.f]);
    assert.ok(cuadro.oxido > 0.4 && cuadro.verde < 0.05, 'el video lleva la pieza donde se ve: ' + JSON.stringify(cuadro));
    const antesFiltro = await fraccion(b.f, OXIDO);
    await toca('#estudioMas', 'AÑADIR');
    await toca('#btnEditAddCam', 'FILTRO');
    await espera(() => editSteps.length === 2 && editSteps[1].engine === 'cam');
    await page.waitForTimeout(700);
    const conFiltro = await fraccion(b.f, OXIDO);
    assert.ok(antesFiltro > 0.4 && conFiltro < 0.1, 'un filtro encima la altera: ' + antesFiltro + ' → ' + conFiltro);
    step('la foto y el video de CAPAS la llevan; un filtro encima la altera', { foto, video: cuadro, antesFiltro, conFiltro });

    // 7 · recargar la trae; con el proyecto borrado queda vacía, avisa y no rompe nada
    await page.evaluate(() => { editSteps.splice(1, 1); _editRefresh(); });
    const guardada = await page.evaluate(() => Object.assign({}, editSteps.find(s => s.engine === 'identidad').params));
    await page.reload();
    await arranca();
    const vuelta = await page.evaluate(() => Object.assign({}, (editSteps.find(s => s.engine === 'identidad') || {}).params));
    assert.deepEqual(vuelta, guardada, 'al recargar la capa vuelve tal cual');
    await page.evaluate(a => flipProyectos.borra(a), A);
    const errores0 = errors.length, consola0 = consola.length;
    await page.reload();
    await arranca();
    await espera(a => flipIdentidad.estado().proyectos.some(p => p.id === a && p.estado === 'falta'), A);
    await page.waitForTimeout(500);
    const vacia = await fraccion([0, 0, 1, 1], VERDE);
    assert.ok(vacia > 0.9, 'la capa sin proyecto deja pasar lo de abajo: ' + vacia);
    await toca('#estudioTira .es-tile[data-i="0"]', 'la capa en la tira');
    assert.ok(await page.locator('.idn-aviso-fila').first().isVisible(), 'su fila avisa que el proyecto ya no está');
    assert.deepEqual(errors.slice(errores0), [], 'sin errores de página con el proyecto borrado');
    assert.deepEqual(consola.slice(consola0), [], 'sin errores de consola con el proyecto borrado');
    step('al recargar vuelve; con su proyecto borrado queda vacía, avisa y no rompe', { vuelta, vacia });

    // 8 · «ABRIR EN CAPAS» desde IDENTIDAD, abierta en el proyecto C (como la deja EDITAR A FONDO)
    await page.addInitScript(() => { window.__flipSesionPrueba = true; });
    await page.evaluate(c => { sessionStorage.setItem('flip.estudio2.abrir', c); }, C);
    await page.goto(URL + '/estudio2/');
    await page.waitForFunction(c => typeof state !== 'undefined' && state.view === 'editor' && state.id === c, C, { timeout: 15000 });
    // (estudio-uno) La página de ESTUDIO ya no ofrece «ABRIR EN ESTUDIO» (CAPAS dejó de tener puerta). El motor de CAPAS
    // sigue recibiendo la pieza como capa por la misma llave de un solo uso: aquí se deja por programa, como la dejaba
    // esa tecla (la llave, la sesión en CAPAS y la pieza guardada), y se vuelve a la app.
    await Promise.all([page.waitForURL(u => !/estudio2/.test(String(u)), { timeout: 15000 }), page.evaluate(async () => {
      sessionStorage.setItem('flip.capas.identidad', state.id);
      let s = null; try { s = JSON.parse(localStorage.getItem('flip.sesion') || 'null'); } catch (_) {}
      localStorage.setItem('flip.sesion', JSON.stringify({ ...(s && typeof s === 'object' ? s : {}), v: s?.v || 1, t: Date.now(), modulo: 'edit' }));
      sucio = true; await persiste(); location.href = '../';
    })]);
    await page.waitForFunction(c => window.flipIdentidad && typeof activeTab !== 'undefined' && activeTab === 'edit' && editSteps.some(s => s.engine === 'identidad' && s.params.id === c), C, { timeout: 20000 });
    await page.waitForFunction(c => { const i = editSteps.findIndex(s => s.engine === 'identidad' && s.params.id === c); return flipEstudio.estado().sel === i && document.querySelector('.idn-panel'); }, C, { timeout: 8000 });
    const aterrizo = await page.evaluate(() => ({ pila: editSteps.map(s => s.engine + ':' + (s.params && s.params.id)), estado: flipEstudio.estado().hoja }));
    assert.deepEqual(errors.slice(errores0), [], 'sin errores de página al ir y volver');
    step('la llave de IDENTIDAD aterriza en CAPAS con su capa puesta y elegida', aterrizo);

    // 9 · NUEVA desde una palabra, y editarla ahí mismo: su texto (fecha dentro), su letra y su acomodo
    await toca('.idn-panel [data-idn="nueva"][data-v="1"]', '＋ NUEVA');
    await page.locator('.idn-panel [data-idn="palabra"]').fill('FERIA DEL LIBRO');
    await toca('.idn-panel [data-idn="crear"]', 'CREAR');
    await espera(c => { const st = editSteps[flipEstudio.estado().sel]; return st && st.engine === 'identidad' && st.params.id !== c && flipIdentidad.doc(st.params.id); }, C);
    const nueva = await page.evaluate(async () => { const id = editSteps[flipEstudio.estado().sel].params.id, p = await flipProyectos.lee(id); return { id, nombre: p && p.nombre, titulo: p && p.doc.objects.find(o => o.role === 'title').text, mini: !!(p && p.mini) }; });
    assert.equal(nueva.titulo, 'FERIA DEL LIBRO', 'la pieza nueva sale de su palabra');
    assert.ok(nueva.mini, 'y se guarda con su miniatura');
    await toca('.idn-panel [data-idn="pestana"][data-v="texto"]', 'TEXTO');
    await page.locator('.idn-panel [data-idn="titulo"]').fill('FERIA · 12 DIC');
    await page.locator('.idn-panel [data-idn="titulo"]').evaluate(e => e.blur());
    await toca('.idn-panel [data-idn="pestana"][data-v="font"]', 'LETRA');
    await toca('.idn-panel [data-idn="estilo"][data-v="2"]', 'la tercera letra');
    await toca('.idn-panel [data-idn="pestana"][data-v="layout"]', 'ACOMODO');
    await toca('.idn-panel [data-idn="estilo"][data-v="4"]', 'EMBLEMA');
    await page.waitForFunction(async id => { const p = await flipProyectos.lee(id), o = r => p.doc.objects.find(x => x.role === r); return p && o('title').text === 'FERIA' && o('date') && o('date').text === '12 DIC' && p.doc.style.font === 2 && p.doc.style.layout === 4; }, nueva.id, { timeout: 6000, polling: 300 });
    assert.deepEqual(errors.slice(errores0), [], 'sin errores de página al crear y editar');
    step('NUEVA desde una palabra; texto (con su fecha), letra y acomodo se editan en la capa y quedan en el proyecto', nueva);

    // 10 · las capas de PINCEL y BANDEJA (un trazo de TRAMA, una figura, una pegatina con texto y un recorte de una foto)
    //      se dibujan en CAPAS de la app igual que en la página de IDENTIDAD, punto por punto
    const PIEZA_LIBRE = `async () => {
      const empaca = puntos => { const bytes = []; let x = 0, y = 0; const delta = n => { let v = n < 0 ? -2 * n - 1 : 2 * n; while (v >= 128) { bytes.push((v % 128) + 128); v = Math.floor(v / 128); } bytes.push(v); };
        for (const p of puntos) { const nx = Math.round(p[0] * 10), ny = Math.round(p[1] * 10); delta(nx - x); delta(ny - y); bytes.push(p[2]); x = nx; y = ny; } let b = ''; for (const c of bytes) b += String.fromCharCode(c); return btoa(b); };
      const hash = c => { const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 2166136261 >>> 0; for (let i = 0; i < px.length; i++) h = Math.imul(h ^ px[i], 16777619) >>> 0; return h; };
      const dibuja = (doc, foto, t) => { const c = document.createElement('canvas'); c.width = 432; c.height = 540; Dibujo.draw(c, doc, foto, t); const h = hash(c); c.width = 0; return h; };
      return { empaca, dibuja };
    }`;
    const enApp = await page.evaluate(async F => {
      await flipIdentidad.cargaMotor();
      const { empaca, dibuja } = await (0, eval)(F)();
      const tipos = ['trazo', 'figura', 'pegatina', 'recorte'].filter(t => Lienzo.tipo(t));
      const c = document.createElement('canvas'); c.width = 320; c.height = 240; const k = c.getContext('2d');
      k.fillStyle = '#1e64c8'; k.fillRect(0, 0, 320, 240); k.fillStyle = '#f0c020'; k.beginPath(); k.arc(160, 120, 70, 0, 7); k.fill();
      const blob = await new Promise(ok => c.toBlob(ok, 'image/png')), fotoId = await flipProyectos.guardaFoto(blob); await flipProyectos.imagen(fotoId);
      const doc = { style: { ...Dibujo.identity('LIBRE', 0), layout: 7, edition: 0, effect: 0, motion: 0, finish: 0 }, format: 0, locks: {}, objects: [], round: 0, photoMeta: null,
        paleta: ['#f3eedd', '#171b12', '#e7442c', '#263fb7', '#dbef81'], fondo: { tipo: 'liso' }, adornos: false };
      const capa = (tipo, opts, extra) => Object.assign(Lienzo.crea(tipo, opts, doc), { id: 'c-' + tipo, x: .5, y: .5, escala: 1, giro: 0 }, extra);
      const pts = []; for (let i = 0; i <= 24; i++) pts.push([-260 + i * 22, Math.sin(i / 3) * 90, 128]);
      doc.objects.push(capa('trazo', {}, { trazos: [{ punta: 'trama', grosor: 30, color: '#e7442c', semilla: 12345, puntos: empaca(pts) }], x: .5, y: .28 }));
      doc.objects.push(capa('figura', { figura: 'estrella5' }, { x: .25, y: .62, escala: .5 }));
      doc.objects.push(capa('pegatina', { figura: 'sello', texto: 'HECHO EN CASA' }, { x: .72, y: .62, escala: .7 }));
      doc.objects.push(capa('recorte', { figura: 'circulo', fotoId, w: 300, h: 300 }, { x: .5, y: .85, escala: .6 }));
      const vacia = { ...doc, objects: [] };
      const ahora = Date.now(), p = { id: 'libre-tipos', v: 1, nombre: 'LIBRE', nombrado: true, creado: ahora, cambiado: ahora, doc, fotoId: null, word: 'LIBRE', meta: null, pick: 0, versions: [], pos: 0, sheet: false, aux: null, uiCategory: null, ui: null, pasado: [], futuro: [], mini: null };
      await flipProyectos.guarda(p);
      return { tipos, h: dibuja(doc, null, .3), vacia: dibuja(vacia, null, .3) };
    }, PIEZA_LIBRE);
    assert.deepEqual(enApp.tipos, ['trazo', 'figura', 'pegatina', 'recorte'], 'el motor de IDENTIDAD en la app trae los tipos de PINCEL y BANDEJA');
    assert.notEqual(enApp.h, enApp.vacia, 'la pieza con esas capas se dibuja (no queda vacía)');
    await page.goto(URL + '/estudio2/');
    await page.waitForFunction(() => typeof Dibujo === 'object' && typeof Lienzo === 'object' && !document.body.dataset.cargando, null, { timeout: 15000 });
    const enIdentidad = await page.evaluate(async F => {
      const { dibuja } = await (0, eval)(F)(), p = await flipProyectos.lee('libre-tipos');
      await flipProyectos.prepara(p);
      return { h: dibuja(p.doc, null, .3) };
    }, PIEZA_LIBRE);
    assert.equal(enIdentidad.h, enApp.h, 'en CAPAS de la app la pieza se dibuja igual que en IDENTIDAD, punto por punto');
    assert.deepEqual(errors.slice(errores0), [], 'sin errores de página con las capas nuevas');
    step('las capas de PINCEL y BANDEJA se dibujan en CAPAS de la app igual que en IDENTIDAD', { app: enApp.h, identidad: enIdentidad.h });
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exit(1); });
