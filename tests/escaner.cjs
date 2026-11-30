// ESCÁNER · lo que se ve es lo que se escanea (v137), el recuadro a mano, la galería de texturas (la misma
// mecánica que los looks de CLON), FONDO (la textura de fondo en ESTUDIO, en un toque) y la LUZ (linterna).
// Con punteros de verdad: toques en un teléfono (395 × 741, y 395 × 821 como un teléfono alto de verdad) y ratón en una
// computadora (1280 × 800). Lo que tiene que seguir siendo verdad:
//   · en ESCÁNER el disparador dice ESCANEAR; no hay cuadrilátero automático ni ficha que cambie sola: lo que
//     se escanea es lo visible del visor, entero;
//   · el recuadro es a mano y opcional: arrastrar en diagonal sobre el visor lo dibuja donde fue el dedo; por
//     dentro se mueve, de una esquina cambia de tamaño (la contraria quieta), con dos dedos encima se escala,
//     y la × lo quita; dos dedos fuera de él siguen siendo el zoom y un deslizar de lado no dibuja nada;
//     escaneado con recuadro, se guarda exactamente esa zona;
//   · NADA SE MUEVE SOLO: con la cámara temblando, ninguna caja de la interfaz (ni el recuadro) se mueve un
//     punto de un cuadro a otro;
//   · al escanear, una línea de luz recorre la zona, la textura vuela a la tira y queda elegida; al carrete
//     NO va ninguna foto;
//   · la galería es la hoja de CLON: tocar una textura la elige y la enseña grande y repetida en el visor; se
//     renombra, se borra con dos toques (uno solo no borra) y se puede deshacer; FONDO —en la galería y junto
//     a la tira— la deja de fondo en ESTUDIO (evento «flip-textura-fondo» con su tesela) y abre ESTUDIO;
//   · LUZ aparece solo si la cámara declara linterna; la enciende y apaga; se apaga sola al salir de
//     ESCÁNER, con la cámara de frente y con la página oculta, y vuelve sola al volver a ESCÁNER.
//   FLIP_URL=http://127.0.0.1:8760 node tests/escaner.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip, pickCamera, pickVariant, ENGINE, PIXEL } = require('./lib/harness.cjs');
const ESC = path.join(__dirname, 'lib', 'texturas-escenas.js');
const REFS = path.join(__dirname, 'lib', 'clon-refs.js');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const EVID = process.env.TEXTURAS_EVIDENCIA || path.join(__dirname, '..', '..', 'alpha2-evidence', 'v137', 'escaner');
const shots = fs.existsSync(path.dirname(EVID)) ? (fs.mkdirSync(path.join(EVID, 'pasos'), { recursive: true }), path.join(EVID, 'pasos')) : null;
const tag = ENGINE === 'webkit' ? '-webkit' : '';
// una tela que llena el visor (lo que se escanea de verdad) y, para la segunda, cemento sobre la mesa
const TELA = { tex: 'tela', lleno: true, repite: 3, aspecto: 1 };
const CEMENTO = { tex: 'cemento', aspecto: 1.2, cabeceo: 18, guinada: -8, giro: 4, tam: 0.8, z: 2.2, repite: 0.9 };
const near = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

// Arrastrar como una persona: con el dedo (Chromium: toques de verdad por el protocolo del navegador) o con
// el ratón (computadora, y el motor de Safari, que no los tiene). pts: [[x, y], …]; dos dedos: pts2.
async function arrastra(page, ctx, pts, pts2) {
  if (ctx.raton) {
    await page.mouse.move(pts[0][0], pts[0][1]); await page.mouse.down();
    for (let i = 1; i < pts.length; i++) await page.mouse.move(pts[i][0], pts[i][1], { steps: 3 });
    await page.mouse.up();
    return;
  }
  const tp = k => [{ x: pts[k][0], y: pts[k][1], id: 1 }].concat(pts2 ? [{ x: pts2[k][0], y: pts2[k][1], id: 2 }] : []);
  await ctx.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(0) });
  for (let i = 1; i < pts.length; i++) { await page.waitForTimeout(16); await ctx.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(i) }); }
  await page.waitForTimeout(16);
  await ctx.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const camino = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);

async function flujo(browser, medida, opts) {
  const desktop = medida === 'computadora';
  const { page, errors, context } = await openFlip(browser, { ...opts, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30, torch: true } });
  const ctx = { raton: desktop || ENGINE === 'webkit', cdp: desktop || ENGINE === 'webkit' ? null : await context.newCDPSession(page) };
  const press = loc => (desktop ? loc.click() : loc.tap());
  const shot = name => (shots ? page.screenshot({ path: path.join(shots, medida + '-' + name + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 72 }) : null);
  await page.addScriptTag({ path: ESC });
  await page.addScriptTag({ path: REFS });
  const fotos = [];
  page.on('download', d => fotos.push(d.suggestedFilename()));
  await page.evaluate(o => {
    texEscenas.instalar(); Object.assign(window.__flipSceneCamera, { scene: 'superficie', freeze: 0, options: o, torchOptions: { linterna: true, luz: 0, sombra: 0 } });
    window.__texAltas = 0; addEventListener('flip-texturas', e => { if (e.detail.tipo === 'add') window.__texAltas++; });
    window.__fondos = []; addEventListener('flip-textura-fondo', e => window.__fondos.push({ id: e.detail.id, nombre: e.detail.nombre, lado: e.detail.lado, canvas: e.detail.tesela instanceof HTMLCanvasElement, w: e.detail.tesela.width, h: e.detail.tesela.height, origen: e.detail.origen, tomado: e.defaultPrevented }));
    // la mano que tiembla: la misma vista corrida y girada un poco al azar en cada cuadro (±7 px, ±0,7°)
    const draw = FlipScenes.draw; let s = 7, ox = 0, oy = 0, th = 0; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5;
    FlipScenes.draw = function (c, w, h, name) {
      if (name !== 'tiembla') return draw.apply(this, arguments);
      const B = window.__tiemblaBase || (window.__tiemblaBase = texEscenas.vista(w, h, window.__flipSceneCamera.tiembla || {}).canvas);
      ox = Math.max(-7, Math.min(7, ox + rnd() * 5)); oy = Math.max(-7, Math.min(7, oy + rnd() * 5)); th = Math.max(-0.012, Math.min(0.012, th + rnd() * 0.008));
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.translate(w / 2 + ox, h / 2 + oy); c.rotate(th); c.drawImage(B, -w / 2, -h / 2); c.restore();
    };
  }, TELA);
  const carrete0 = await page.evaluate(async () => (await flipCarrete.stats()).count);
  const visorRect = () => page.evaluate(() => { const r = display.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });

  // 1 · Entrar a ESCÁNER: el disparador dice ESCANEAR; ni cuadrilátero ni ficha: la zona es lo visible entero
  await pickCamera(page, 'ESCANER');
  await page.waitForFunction(() => camFamily === 'ESCANER' && flipEscaner.state().frame > 30, null, { timeout: 20000 });
  await page.waitForTimeout(900);
  const antes = await page.evaluate(() => {
    const st = flipEscaner.state(), vis = typeof cropCoordsForDims === 'function' ? cropCoordsForDims(vid.videoWidth, vid.videoHeight, display.width, display.height).map(v => +v.toFixed(2)) : null;
    return { rotulo: document.querySelector('[data-mode-label="foto"]').textContent, aria: document.getElementById('deckShutter').getAttribute('aria-label'), clase: document.body.classList.contains('escaner-activo'), found: st.found, dets: st.dets, ficha: document.querySelectorAll('.esc-ficha').length, recuadro: flipEscaner.recuadro.estado().on, zona: flipEscaner.recuadro.zona(), visible: vis };
  });
  assert.ok(/ESCANEAR/i.test(antes.rotulo) && antes.aria === 'Escanear' && antes.clase, medida + ': en ESCÁNER el disparador es escanear: ' + JSON.stringify(antes));
  assert.ok(!antes.found && antes.dets === 0 && antes.ficha === 0 && !antes.recuadro && near(antes.zona, antes.visible, 0.5), medida + ': sin cuadrilátero automático ni ficha: lo que se escanea es lo visible entero: ' + JSON.stringify(antes));
  await shot('1-entra');

  // 2 · Escanear lo visible: la pasada, la textura que vuela y llega a la tira, elegida; sin foto
  await press(page.locator('#deckShutter'));
  await page.waitForTimeout(240);
  const pasada = await page.evaluate(() => flipEscaner.escaneando());
  await shot('2-pasada');
  await page.waitForFunction(() => !!document.querySelector('.esc-vuela'), null, { timeout: 8000 });
  await page.waitForTimeout(120);
  await shot('3-vuela');
  await page.waitForFunction(() => window.__texAltas === 1 && !flipEscaner.escaneando(), null, { timeout: 15000 });
  await page.waitForTimeout(350);
  const llego = await page.evaluate(async () => {
    const c = (await flipTexturas.list())[0], chip = [...document.querySelectorAll('.tex-mini-tecla.is-on')].find(b => b.offsetParent), pill = document.getElementById('texPildora');
    return { id: c.id, nombre: c.nombre, elegida: flipTexturas.elegida(), chip: chip ? +chip.dataset.id : null, pildora: !!pill && !pill.hidden, carrete: (await flipCarrete.stats()).count, guardo: flipEscaner.state().lastSave, zona: flipEscaner.recuadro.zona() };
  });
  await shot('4-llego');
  assert.ok(pasada, medida + ': al tocar el disparador empieza la pasada');
  assert.ok(llego.elegida === llego.id && llego.chip === llego.id && !llego.pildora, medida + ': la textura llega a la tira, elegida (sin píldora encima del visor): ' + JSON.stringify(llego));
  assert.ok(near(llego.guardo.crop, llego.zona, 1) && !llego.guardo.recuadro, medida + ': se escaneó exactamente lo visible: ' + JSON.stringify({ guardo: llego.guardo.crop, zona: llego.zona }));
  assert.ok(llego.carrete === carrete0 && fotos.length === 0, medida + ': al carrete no va ninguna foto: ' + JSON.stringify({ carrete: [carrete0, llego.carrete], fotos }));
  step(medida + ': escanear lo visible', { textura: llego.nombre, zona: llego.zona, aspecto: llego.guardo.aspect });

  // 3 · El recuadro a mano: dibujarlo en diagonal, moverlo, cambiarle el tamaño, (dos dedos) y quitarlo
  const V = await visorRect(), at = (fx, fy) => [V[0] + V[2] * fx, V[1] + V[3] * fy];
  const zoom0 = await page.evaluate(() => flipGestos.estado().z);
  await arrastra(page, ctx, camino(at(0.22, 0.24), at(0.7, 0.78), 8));
  await page.waitForTimeout(250);
  const dib = await page.evaluate(() => ({ rec: flipEscaner.recuadro.estado(), fam: camFamily, z: flipGestos.estado().z }));
  const quiere = [V[0] + V[2] * 0.22, V[1] + V[3] * 0.24, V[2] * 0.48, V[3] * 0.54];
  assert.ok(dib.rec.on && dib.rec.visible && near(dib.rec.caja, quiere, 3) && dib.fam === 'ESCANER' && dib.z === zoom0, medida + ': arrastrar en diagonal dibuja el recuadro donde fue el dedo (sin zoom ni cambio de cámara): ' + JSON.stringify({ dib, quiere }));
  await shot('5-recuadro');
  // moverlo desde dentro
  const c0 = dib.rec.caja, mid = [c0[0] + c0[2] * 0.4, c0[1] + c0[3] * 0.62];
  await arrastra(page, ctx, camino(mid, [mid[0] - 30, mid[1] + 22], 6));
  await page.waitForTimeout(150);
  const mov = await page.evaluate(() => flipEscaner.recuadro.estado());
  assert.ok(near(mov.caja, [c0[0] - 30, c0[1] + 22, c0[2], c0[3]], 2), medida + ': arrastrado por dentro, se mueve con el dedo: ' + JSON.stringify({ antes: c0, despues: mov.caja }));
  // la esquina de abajo a la derecha: la de arriba a la izquierda queda quieta
  const c1 = mov.caja, esq = [c1[0] + c1[2] - 6, c1[1] + c1[3] - 6];
  await arrastra(page, ctx, camino(esq, [esq[0] - 44, esq[1] - 30], 6));
  await page.waitForTimeout(150);
  const esc1 = await page.evaluate(() => flipEscaner.recuadro.estado());
  assert.ok(near(esc1.caja, [c1[0], c1[1], c1[2] - 44, c1[3] - 30], 2), medida + ': de una esquina cambia de tamaño y la contraria no se mueve: ' + JSON.stringify({ antes: c1, despues: esc1.caja }));
  if (!ctx.raton) {
    // dos dedos encima del recuadro lo agrandan; dos dedos fuera son del zoom y el recuadro no se toca
    const c2 = esc1.caja, cx = c2[0] + c2[2] / 2, cy = c2[1] + c2[3] / 2;
    await arrastra(page, ctx, camino([cx - 18, cy - 10], [cx - 40, cy - 22], 6), camino([cx + 18, cy + 10], [cx + 40, cy + 22], 6));
    await page.waitForTimeout(200);
    const pin = await page.evaluate(() => ({ rec: flipEscaner.recuadro.estado(), z: flipGestos.estado().z }));
    assert.ok(pin.rec.caja[2] > c2[2] * 1.5 && pin.rec.caja[3] > c2[3] * 1.5 && pin.z === zoom0, medida + ': dos dedos sobre el recuadro lo escalan (y no hacen zoom): ' + JSON.stringify({ antes: c2, pin }));
    // (el recuadro, a un lado, para que los dos dedos caigan fuera de él)
    await page.evaluate(() => flipEscaner.recuadro.pon(0.06, 0.1, 0.34, 0.4));
    await page.waitForTimeout(150);
    const c3 = (await page.evaluate(() => flipEscaner.recuadro.estado())).caja, fuera = at(0.72, 0.6);
    await arrastra(page, ctx, camino([fuera[0], fuera[1] - 20], [fuera[0], fuera[1] - 60], 6), camino([fuera[0], fuera[1] + 20], [fuera[0], fuera[1] + 60], 6));
    await page.waitForTimeout(300);
    const zoo = await page.evaluate(() => ({ rec: flipEscaner.recuadro.estado(), z: flipGestos.estado().z }));
    assert.ok(zoo.z > zoom0 * 1.3 && near(zoo.rec.caja, c3, 0.5), medida + ': dos dedos fuera del recuadro son del zoom; el recuadro no se mueve: ' + JSON.stringify({ zoo, c3 }));
    await page.evaluate(() => flipGestos.zoom(1));
    await page.waitForTimeout(300);
    step(medida + ': dos dedos', { recuadro: [c2[2], c2[3]].map(Math.round) + ' → ' + [pin.rec.caja[2], pin.rec.caja[3]].map(Math.round), zoomFuera: +zoo.z.toFixed(2) });
  }
  // NADA SE MUEVE SOLO: la cámara tiembla y ninguna caja de la interfaz se mueve (ni el recuadro)
  // (lo que dejó el último gesto —el factor de zoom, el valor en la pantallita— se va solo: se espera a que se vaya)
  await page.waitForFunction(() => !document.querySelector('#shellLcd.is-readout, #gesZoom.is-on, #gesNombre.is-on'), null, { timeout: 6000 });
  await page.evaluate(o => { window.__flipSceneCamera.tiembla = o; window.__tiemblaBase = null; Object.assign(window.__flipSceneCamera, { scene: 'tiembla', freeze: null }); }, TELA);
  await page.waitForTimeout(500);
  const quieto = await page.evaluate(async () => {
    const vis = el => { const r = el.getBoundingClientRect(); return r.width >= 1 && r.height >= 1 && getComputedStyle(el).visibility !== 'hidden'; };
    const all = [...document.querySelectorAll('body *')].filter(el => !el.closest('[hidden]') && vis(el)), base = all.map(el => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
    let max = 0, quien = ''; const f0 = flipEscaner.state().frame;
    for (let k = 0; k < 45; k++) {
      await new Promise(r => requestAnimationFrame(r));
      all.forEach((el, i) => { const r = el.getBoundingClientRect(), d = Math.max(Math.abs(r.left - base[i][0]), Math.abs(r.top - base[i][1]), Math.abs(r.width - base[i][2]), Math.abs(r.height - base[i][3])); if (d > max) { max = d; quien = (el.id || el.className || el.tagName) + ''; } });
    }
    return { elementos: all.length, max, quien, cuadros: flipEscaner.state().frame - f0 };
  });
  assert.ok(quieto.max === 0 && quieto.cuadros >= 10 && quieto.elementos > 40, medida + ': con la cámara temblando, nada de la interfaz se mueve (0 puntos): ' + JSON.stringify(quieto));
  step(medida + ': nada se mueve solo', quieto);
  await page.evaluate(o => Object.assign(window.__flipSceneCamera, { scene: 'superficie', freeze: 0, options: o }), TELA);
  await page.waitForTimeout(300);
  // escanear con el recuadro: se guarda exactamente esa zona
  await press(page.locator('#deckShutter'));
  await page.waitForTimeout(260);
  await shot('6-escanea-recuadro');
  await page.waitForFunction(() => window.__texAltas === 2 && !flipEscaner.escaneando(), null, { timeout: 15000 });
  await page.waitForTimeout(300);
  const conRec = await page.evaluate(() => ({ guardo: flipEscaner.state().lastSave, zona: flipEscaner.recuadro.zona(), rec: flipEscaner.recuadro.estado() }));
  const zr = conRec.zona;
  assert.ok(conRec.guardo.recuadro && near(conRec.guardo.crop, zr, 1) && Math.abs(conRec.guardo.aspect / (zr[2] / zr[3]) - 1) < 0.02, medida + ': escaneado con recuadro, se guarda exactamente esa zona: ' + JSON.stringify(conRec));
  // quitarlo con la ×
  await press(page.locator('#escMarco .esc-quita'));
  await page.waitForTimeout(200);
  const quitado = await page.evaluate(() => ({ rec: flipEscaner.recuadro.estado(), capa: !!document.getElementById('escMarco') && !document.getElementById('escMarco').hidden }));
  assert.ok(!quitado.rec.on && !quitado.capa, medida + ': la × quita el recuadro: ' + JSON.stringify(quitado));
  await shot('7-quitado');
  // un deslizar de lado no dibuja nada (es de los favoritos: puede pasar a otra cámara o variante)
  const fam0 = await page.evaluate(() => camFamily + ' ' + camVariant);
  await arrastra(page, ctx, camino(at(0.75, 0.5), at(0.25, 0.52), 6));
  await page.waitForTimeout(400);
  const lado = await page.evaluate(() => ({ rec: flipEscaner.recuadro.estado().on, fam: camFamily + ' ' + camVariant }));
  assert.ok(!lado.rec, medida + ': un deslizar de lado no dibuja un recuadro: ' + JSON.stringify(lado));
  if (lado.fam !== fam0) { if (!/^ESCANER /.test(lado.fam)) await pickCamera(page, 'ESCANER'); if (await page.evaluate(() => camVariant !== 'PLANA')) await pickVariant(page, 'PLANA'); await page.waitForFunction(() => camFamily === 'ESCANER' && camVariant === 'PLANA' && vid.videoWidth > 0, null, { timeout: 10000 }); await page.waitForTimeout(400); }
  step(medida + ': el recuadro a mano', { dibujado: dib.rec.caja.map(Math.round), movido: mov.caja.slice(0, 2).map(Math.round), esquina: esc1.caja.slice(2).map(Math.round), guardo: conRec.guardo.crop, deslizarDeLado: lado.fam === fam0 ? 'sin cambio' : 'favorito: ' + lado.fam });

  // 4 · La galería (la hoja de CLON): tocar una textura la elige y la enseña grande y repetida
  await press(page.locator('.tex-rapidas [data-tex="galeria"]:visible, .tex-teclas [data-tex="galeria"]:visible').first());
  await page.waitForFunction(() => { const s = document.getElementById('texGaleria'); return s && !s.hidden && s.querySelectorAll('.clon-carta').length === 2; }, null, { timeout: 6000 });
  await press(page.locator('#texGaleria .clon-carta[data-id="' + llego.id + '"]'));
  await page.waitForFunction(id => flipTexturas.elegida() === id && !!flipTexturas._mirando(), llego.id, { timeout: 6000 });
  await page.waitForTimeout(400);
  const hoja = await page.evaluate(() => { const s = document.getElementById('texGaleria'), r = s.getBoundingClientRect(), v = display.getBoundingClientRect(); return { cartas: s.querySelectorAll('.clon-carta').length, elegida: s.querySelector('.clon-carta.is-on b').textContent, acciones: [...s.querySelectorAll('.clon-elegido .clon-tecla, .clon-cabeza .clon-tecla')].filter(b => !b.hidden).map(b => b.textContent), hoja: [Math.round(r.left), Math.round(r.width), Math.round(r.height)], visor: [Math.round(v.left), Math.round(v.right), Math.round(v.width)] }; });
  await shot('8-galeria');
  assert.ok(hoja.cartas === 2 && hoja.elegida === llego.nombre && ['★', 'BORRAR', 'FONDO', 'CLON', 'EXPORTAR', 'ABRIR', 'LISTO'].every(a => hoja.acciones.some(t => t.toUpperCase() === a)), medida + ': la hoja de texturas, con sus acciones: ' + JSON.stringify(hoja));
  if (desktop) assert.ok(hoja.hoja[0] >= hoja.visor[1] - 4 && hoja.hoja[1] <= 380, 'computadora: la hoja va a la derecha del visor, sin taparlo: ' + JSON.stringify(hoja));

  // 5 · Renombrarla
  // (al tocar el nombre se selecciona entero: se escribe encima, como en CLON)
  await press(page.locator('#texGaleria .tex-nombre'));
  await page.waitForTimeout(250);
  await page.keyboard.type('lino del patio');
  await page.keyboard.press('Enter');
  await page.waitForFunction(id => { const b = document.querySelector('#texGaleria .clon-carta[data-id="' + id + '"] b'); return b && b.textContent === 'LINO DEL PATIO'; }, llego.id, { timeout: 4000 })
    .catch(async error => { throw new Error('renombrar: ' + JSON.stringify(await page.evaluate(id => ({ campo: document.querySelector('#texGaleria .tex-nombre').value, foco: document.activeElement && document.activeElement.className, carta: (document.querySelector('#texGaleria .clon-carta[data-id="' + id + '"] b') || {}).textContent }), llego.id)) + ' · ' + error.message); });
  const nombre = await page.evaluate(async id => (await flipTexturas.list()).find(c => c.id === id).nombre, llego.id);
  assert.equal(nombre, 'LINO DEL PATIO', medida + ': se renombra desde su nombre');

  // 6 · FONDO desde la galería: de fondo en ESTUDIO, que se abre con ella puesta
  const volverACam = async () => {
    await press(page.locator('#shellModule'));
    await press(page.locator('#shellLauncher [data-module="cam"]'));
    await page.waitForFunction(() => activeTab === 'cam' && camFamily === 'ESCANER' && vid.videoWidth > 0, null, { timeout: 10000 });
    await page.waitForTimeout(500);
  };
  // (ESTUDIO la toma —preventDefault— y la pone de fuente: editSource { type: 'textura', id }; si nadie la toma, texturas.js deja una capa TEXTURA en modo FONDO al fondo de la pila)
  const fondoEn = id => page.evaluate(id => { const d = window.__fondos[window.__fondos.length - 1] || null, s0 = editSteps[0]; return { tab: activeTab, evento: d, fuente: typeof editSource !== 'undefined' ? editSource : null, capaFondo: !!(s0 && s0.engine === 'textura' && s0.params.modo === 'fondo' && s0.params.id === id) }; }, id);
  const tieneFondo = (f, id) => f.capaFondo || !!(f.evento && f.evento.tomado && f.fuente && f.fuente.type === 'textura' && f.fuente.id === id);
  const limpiaFondo = () => page.evaluate(() => { for (let i = editSteps.length - 1; i >= 0; i--) if (editSteps[i].engine === 'textura') editSteps.splice(i, 1); if (window._editPonFuente && editSource.type === 'textura') window._editPonFuente({ type: 'cam' }); if (window._editRefresh) window._editRefresh(); });
  await press(page.locator('#texGaleria [data-tex="fondo"]'));
  await page.waitForFunction(() => activeTab === 'edit' && window.__fondos.length === 1, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  const f1 = await fondoEn(llego.id);
  await shot('9-fondo-estudio');
  assert.ok(f1.tab === 'edit' && f1.evento.id === llego.id && f1.evento.canvas && Math.max(f1.evento.w, f1.evento.h) === 1024 && f1.evento.origen === 'galeria', medida + ': FONDO abre ESTUDIO y le pasa la textura con su tesela: ' + JSON.stringify(f1));
  assert.ok(tieneFondo(f1, llego.id), medida + ': ESTUDIO la tiene de fondo: ' + JSON.stringify(f1));
  await limpiaFondo();
  await volverACam();
  // 7 · FONDO junto a la tira: un toque
  const fondoKey = page.locator('.tex-rapidas [data-tex="fondo"]:visible, .tex-teclas [data-tex="fondo"]:visible').first();
  await press(fondoKey);
  await page.waitForFunction(() => activeTab === 'edit' && window.__fondos.length === 2, null, { timeout: 8000 });
  const f2 = await fondoEn(llego.id);
  assert.ok(f2.tab === 'edit' && f2.evento.id === llego.id && f2.evento.origen === 'tira' && tieneFondo(f2, llego.id), medida + ': FONDO junto a la tira, en un toque: ' + JSON.stringify(f2));
  step(medida + ': FONDO (galería y tira) la deja de fondo en ESTUDIO', { evento: f1.evento, fuente: f1.fuente, capaDeReserva: f1.capaFondo });
  await limpiaFondo();
  await volverACam();

  // 8 · Borrarla: un toque no borra (pide confirmar); el segundo sí, y se puede deshacer
  await press(page.locator('.tex-rapidas [data-tex="galeria"]:visible, .tex-teclas [data-tex="galeria"]:visible').first());
  await page.waitForFunction(() => !document.getElementById('texGaleria').hidden, null, { timeout: 5000 });
  await press(page.locator('#texGaleria .clon-carta[data-id="' + llego.id + '"]'));
  await press(page.locator('#texGaleria [data-tex="borrar"]'));
  await page.waitForTimeout(250);
  const unToque = await page.evaluate(async () => ({ boton: document.querySelector('#texGaleria [data-tex="borrar"]').textContent, n: (await flipTexturas.list()).length }));
  await press(page.locator('#texGaleria [data-tex="borrar"]'));
  await page.waitForFunction(() => document.querySelectorAll('#texGaleria .clon-carta').length === 1, null, { timeout: 5000 });
  const borrada = await page.evaluate(async () => ({ n: (await flipTexturas.list()).length, deshacer: !document.querySelector('#texGaleria .clon-deshacer').hidden }));
  await shot('10-borrar');
  assert.ok(/¿BORRAR\?/.test(unToque.boton) && unToque.n === 2 && borrada.n === 1 && borrada.deshacer, medida + ': BORRAR pide confirmar, borra al segundo toque y deja deshacer: ' + JSON.stringify({ unToque, borrada }));
  await press(page.locator('#texGaleria [data-tex="deshacer"]'));
  await page.waitForFunction(() => document.querySelectorAll('#texGaleria .clon-carta').length === 2, null, { timeout: 5000 });
  const vuelta = await page.evaluate(async id => (await flipTexturas.list()).some(c => c.id === id && c.nombre === 'LINO DEL PATIO'), llego.id);
  assert.ok(vuelta, medida + ': DESHACER la devuelve con su nombre');
  step(medida + ': borrar con confirmación y deshacer', { boton: unToque.boton });
  await press(page.locator('#texGaleria [data-tex="cerrar"]'));

  // 9 · La LUZ: aparece (la cámara de atrás declara linterna), enciende, se apaga sola y vuelve
  const luzKey = page.locator('.esc-luz:visible').first();
  await page.waitForFunction(() => [...document.querySelectorAll('.esc-luz')].some(b => b.offsetParent), null, { timeout: 5000 });
  await press(luzKey);
  await page.waitForFunction(() => flipEscaner.luz.estado().on && window.__flipSceneCameraState.torch.slice(-1)[0] === true, null, { timeout: 5000 });
  await page.waitForTimeout(600);
  await shot('11-luz');
  const encendida = await page.evaluate(() => ({ luz: flipEscaner.luz.estado(), tecla: [...document.querySelectorAll('.esc-luz')].filter(b => b.offsetParent).map(b => b.className.includes('is-on'))[0] }));
  // (sale de ESCÁNER: se apaga; vuelve: se enciende sola)
  await pickCamera(page, 'CLON');
  await page.waitForFunction(() => !flipEscaner.luz.estado().on && window.__flipSceneCameraState.torch.slice(-1)[0] === false, null, { timeout: 5000 });
  await pickCamera(page, 'ESCANER');
  await page.waitForFunction(() => flipEscaner.luz.estado().on && window.__flipSceneCameraState.torch.slice(-1)[0] === true, null, { timeout: 6000 });
  // (la página oculta: se apaga)
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForFunction(() => !flipEscaner.luz.estado().on, null, { timeout: 4000 });
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForFunction(() => flipEscaner.luz.estado().on, null, { timeout: 6000 });
  // (la cámara de frente: la tecla se va y la luz se apaga)
  await press(page.locator('#deckFlip'));
  await page.waitForFunction(() => facingMode === 'user' && !flipEscaner.luz.estado().on && ![...document.querySelectorAll('.esc-luz')].some(b => b.offsetParent), null, { timeout: 8000 }).catch(async error => { throw new Error('frontal: ' + JSON.stringify(await page.evaluate(() => ({ facing: facingMode, luz: flipEscaner.luz.estado(), teclas: [...document.querySelectorAll('.esc-luz')].map(b => [b.hidden, !!b.offsetParent]), fam: camFamily, tab: activeTab, frame: flipEscaner.state().frame }))) + ' · ' + error.message); });
  await press(page.locator('#deckFlip'));
  await page.waitForFunction(() => facingMode === 'environment' && flipEscaner.luz.estado().on, null, { timeout: 8000 });
  await press(page.locator('.esc-luz:visible').first());
  await page.waitForFunction(() => !flipEscaner.luz.estado().on && !flipEscaner.luz.estado().quiere, null, { timeout: 5000 });
  assert.ok(encendida.luz.on && encendida.tecla, medida + ': LUZ enciende la linterna: ' + JSON.stringify(encendida));
  step(medida + ': LUZ', { pista: await page.evaluate(() => window.__flipSceneCameraState.torch.join(',')) });

  // 10 · Al salir de ESCÁNER, el disparador vuelve a ser el de foto
  await pickCamera(page, 'CLON');
  await page.waitForTimeout(1200);
  const fuera = await page.evaluate(() => ({ rotulo: document.querySelector('[data-mode-label="foto"]').textContent, aria: document.getElementById('deckShutter').getAttribute('aria-label'), clase: document.body.classList.contains('escaner-activo') }));
  assert.ok(!/ESCANEAR/i.test(fuera.rotulo) && fuera.aria !== 'Escanear' && !fuera.clase, medida + ': fuera de ESCÁNER el disparador vuelve a ser el de foto: ' + JSON.stringify(fuera));
  assert.deepEqual(fotos, [], medida + ': ningún escaneo bajó una foto');
  // (el aviso «ResizeObserver loop…» del motor de Safari es ruido de los observadores de la banda, como en tests/gestos.cjs)
  const errs = errors.filter(e => !/ResizeObserver loop/.test(e));
  assert.deepEqual(errs, [], medida + ': sin errores de página: ' + errs.join(' | '));
  return { page, context };
}

(async () => {
  const browser = await launch();
  try {
    const tel = await flujo(browser, 'telefono', {});
    // La galería de texturas junto a la de looks de CLON (la misma mecánica): las dos hojas en el teléfono
    if (shots) {
      const { page } = tel;
      await page.evaluate(async () => { for (const r of [clonRefs.dots(), clonRefs.dots()]) await flipClon.adopt(r); });
      await pickCamera(page, 'CLON');
      await page.waitForTimeout(700);
      await page.locator('[data-clon="galeria"]:visible').first().tap();
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(shots, 'junto-clon' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 72 });
      await page.keyboard.press('Escape');
      await pickCamera(page, 'ESCANER');
      await page.waitForTimeout(900);
      await page.locator('.tex-rapidas [data-tex="galeria"]:visible, .tex-teclas [data-tex="galeria"]:visible').first().tap();
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(shots, 'junto-texturas' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 72 });
      // y la tecla CLON de la galería: la textura pasa a ser el grano del look de CLON
      await page.locator('#texGaleria [data-tex="clon"]').tap();
      await page.waitForFunction(() => camFamily === 'CLON' && flipClon.looks().some(l => l.textura), null, { timeout: 6000 });
      step('la tecla CLON de la galería pone la textura en el look', { look: await page.evaluate(() => { const l = flipClon.looks().find(x => x.textura); return l.name + ' · ' + l.textura.nombre; }) });
    }
    await tel.context.close();
    // Un teléfono alto de verdad (395 × 821) en la piel OBJETO
    const px = await flujo(browser, 'pixel-objeto', { piel: 'objeto', context: { ...(ENGINE === 'webkit' ? {} : PIXEL), viewport: { width: 395, height: 821 } } });
    await px.context.close();
    const pc = await flujo(browser, 'computadora', { desktop: true });
    await pc.context.close();
    // Sin linterna en la cámara: no hay tecla LUZ
    const sin = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30, torch: false } });
    await sin.page.addScriptTag({ path: ESC });
    await sin.page.evaluate(o => { texEscenas.instalar(); Object.assign(window.__flipSceneCamera, { scene: 'superficie', freeze: 0, options: o }); }, TELA);
    await pickCamera(sin.page, 'ESCANER');
    await sin.page.waitForFunction(() => camFamily === 'ESCANER' && flipEscaner.state().frame > 30, null, { timeout: 20000 });
    await sin.page.waitForTimeout(800);
    const sinLuz = await sin.page.evaluate(() => ({ visible: [...document.querySelectorAll('.esc-luz')].some(b => b.offsetParent), estado: flipEscaner.luz.estado() }));
    assert.ok(!sinLuz.visible && !sinLuz.estado.puede, 'sin linterna en la cámara, la tecla LUZ no aparece: ' + JSON.stringify(sinLuz));
    step('sin linterna: sin tecla LUZ', sinLuz);
    await sin.context.close();
    console.log('\nESCÁNER: todo en orden');
  } finally { await browser.close(); }
})().catch(error => { console.error('\n✗ ' + (error && error.stack || error)); process.exit(1); });
