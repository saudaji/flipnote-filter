// ESCÁNER · escanear que se sienta escanear, la galería de texturas (la misma mecánica que los looks de
// CLON) y la LUZ (linterna). Con punteros de verdad: toques en un teléfono (395 × 741) y ratón en una
// computadora (1280 × 800). Lo que tiene que seguir siendo verdad:
//   · en ESCÁNER el disparador dice ESCANEAR; el visor enseña la zona entera con sus esquinas;
//   · al tocarlo, una línea de luz recorre la zona, la textura aparece y vuela a la tira, donde queda
//     elegida, con su nombre en la píldora; al carrete NO va ninguna foto;
//   · la galería es la hoja de CLON: tocar una textura la elige y la enseña grande y repetida en el visor;
//     se renombra, va a ESTUDIO, se borra con dos toques (uno solo no borra) y se puede deshacer;
//   · LUZ aparece solo si la cámara declara linterna; la enciende y apaga; se apaga sola al salir de
//     ESCÁNER, con la cámara de frente y con la página oculta, y vuelve sola al volver a ESCÁNER.
//   FLIP_URL=http://127.0.0.1:8760 node tests/escaner.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip, pickCamera, ENGINE } = require('./lib/harness.cjs');
const ESC = path.join(__dirname, 'lib', 'texturas-escenas.js');
const REFS = path.join(__dirname, 'lib', 'clon-refs.js');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const EVID = process.env.TEXTURAS_EVIDENCIA || path.join(__dirname, '..', '..', 'alpha2-evidence', 'v136', 'escaner');
const shots = fs.existsSync(path.dirname(EVID)) ? (fs.mkdirSync(path.join(EVID, 'pasos'), { recursive: true }), path.join(EVID, 'pasos')) : null;
const tag = ENGINE === 'webkit' ? '-webkit' : '';
const TELA = { tex: 'tela', aspecto: 1.25, cabeceo: 26, guinada: 10, giro: 5, tam: 0.75, z: 2.2, repite: 3 };
const CEMENTO = { tex: 'cemento', aspecto: 1.2, cabeceo: 18, guinada: -8, giro: 4, tam: 0.8, z: 2.2, repite: 0.9 };

async function flujo(browser, desktop) {
  const medida = desktop ? 'computadora' : 'telefono';
  const { page, errors, context } = await openFlip(browser, { desktop, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30, torch: true } });
  const press = loc => (desktop ? loc.click() : loc.tap());
  const shot = name => (shots ? page.screenshot({ path: path.join(shots, medida + '-' + name + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 78 }) : null);
  await page.addScriptTag({ path: ESC });
  await page.addScriptTag({ path: REFS });
  const fotos = [];
  page.on('download', d => fotos.push(d.suggestedFilename()));
  await page.evaluate(o => { texEscenas.instalar(); Object.assign(window.__flipSceneCamera, { scene: 'superficie', freeze: 0, options: o, torchOptions: { linterna: true, luz: 0, sombra: 0 } }); window.__texAltas = 0; addEventListener('flip-texturas', e => { if (e.detail.tipo === 'add') window.__texAltas++; }); }, TELA);
  const carrete0 = await page.evaluate(async () => (await flipCarrete.stats()).count);

  // 1 · Entrar a ESCÁNER: el disparador dice ESCANEAR y el visor enseña la zona
  await pickCamera(page, 'ESCANER');
  await page.waitForFunction(() => camFamily === 'ESCANER' && flipEscaner.state().found && flipEscaner.state().frame > 30, null, { timeout: 20000 });
  await page.waitForTimeout(700);
  const antes = await page.evaluate(() => ({ rotulo: document.querySelector('[data-mode-label="foto"]').textContent, aria: document.getElementById('deckShutter').getAttribute('aria-label'), clase: document.body.classList.contains('escaner-activo'), modo: flipEscaner.state().modo }));
  assert.ok(/ESCANEAR/i.test(antes.rotulo) && antes.aria === 'Escanear' && antes.clase && antes.modo === 'bordes', medida + ': en ESCÁNER el disparador es escanear: ' + JSON.stringify(antes));
  await shot('1-zona');

  // 2 · Escanear: la pasada, la textura que vuela y llega a la tira, elegida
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
    const c = (await flipTexturas.list())[0], pill = document.getElementById('texPildora'), chip = [...document.querySelectorAll('.tex-mini-tecla.is-on')].find(b => b.offsetParent);
    return { id: c.id, nombre: c.nombre, elegida: flipTexturas.elegida(), chip: chip ? +chip.dataset.id : null, pildora: pill && !pill.hidden ? pill.textContent : '', carrete: (await flipCarrete.stats()).count };
  });
  await shot('4-llego');
  assert.ok(pasada, medida + ': al tocar el disparador empieza la pasada');
  assert.ok(llego.elegida === llego.id && llego.chip === llego.id && llego.pildora.includes(llego.nombre), medida + ': la textura llega a la tira, elegida, con su nombre: ' + JSON.stringify(llego));
  assert.ok(llego.carrete === carrete0 && fotos.length === 0, medida + ': al carrete no va ninguna foto: ' + JSON.stringify({ carrete: [carrete0, llego.carrete], fotos }));
  step(medida + ': escanear', { textura: llego.nombre, carrete: llego.carrete });

  // (una segunda, de otra superficie, para tener de dónde elegir)
  await page.evaluate(o => Object.assign(window.__flipSceneCamera, { options: o }), CEMENTO);
  await page.waitForTimeout(1500);
  await press(page.locator('#deckShutter'));
  await page.waitForFunction(() => window.__texAltas === 2 && !flipEscaner.escaneando(), null, { timeout: 15000 });
  await page.waitForTimeout(300);

  // 3 · La galería (la hoja de CLON): tocar una textura la elige y la enseña grande y repetida
  await press(page.locator('.tex-rapidas [data-tex="galeria"]:visible, .tex-teclas [data-tex="galeria"]:visible').first());
  await page.waitForFunction(() => { const s = document.getElementById('texGaleria'); return s && !s.hidden && s.querySelectorAll('.clon-carta').length === 2; }, null, { timeout: 6000 });
  await press(page.locator('#texGaleria .clon-carta[data-id="' + llego.id + '"]'));
  await page.waitForFunction(id => flipTexturas.elegida() === id && !!flipTexturas._mirando(), llego.id, { timeout: 6000 });
  await page.waitForTimeout(400);
  const hoja = await page.evaluate(() => { const s = document.getElementById('texGaleria'), r = s.getBoundingClientRect(), v = display.getBoundingClientRect(); return { cartas: s.querySelectorAll('.clon-carta').length, elegida: s.querySelector('.clon-carta.is-on b').textContent, acciones: [...s.querySelectorAll('.clon-elegido .clon-tecla')].map(b => b.textContent), hoja: [Math.round(r.left), Math.round(r.width), Math.round(r.height)], visor: [Math.round(v.left), Math.round(v.right), Math.round(v.width)] }; });
  await shot('5-galeria');
  assert.ok(hoja.cartas === 2 && hoja.elegida === llego.nombre && ['★', 'BORRAR', 'ESTUDIO', 'CLON', 'EXPORTAR'].every(a => hoja.acciones.some(t => t.toUpperCase() === a)), medida + ': la hoja de texturas, con sus acciones: ' + JSON.stringify(hoja));
  if (desktop) assert.ok(hoja.hoja[0] >= hoja.visor[1] - 4 && hoja.hoja[1] <= 380, 'computadora: la hoja va a la derecha del visor, sin taparlo: ' + JSON.stringify(hoja));

  // 4 · Renombrarla
  // (al tocar el nombre se selecciona entero: se escribe encima, como en CLON)
  await press(page.locator('#texGaleria .tex-nombre'));
  await page.waitForTimeout(250);
  await page.keyboard.type('lino del patio');
  await page.keyboard.press('Enter');
  await page.waitForFunction(id => { const b = document.querySelector('#texGaleria .clon-carta[data-id="' + id + '"] b'); return b && b.textContent === 'LINO DEL PATIO'; }, llego.id, { timeout: 4000 })
    .catch(async error => { throw new Error('renombrar: ' + JSON.stringify(await page.evaluate(id => ({ campo: document.querySelector('#texGaleria .tex-nombre').value, foco: document.activeElement && document.activeElement.className, carta: (document.querySelector('#texGaleria .clon-carta[data-id="' + id + '"] b') || {}).textContent }), llego.id)) + ' · ' + error.message); });
  const nombre = await page.evaluate(async id => (await flipTexturas.list()).find(c => c.id === id).nombre, llego.id);
  assert.equal(nombre, 'LINO DEL PATIO', medida + ': se renombra desde su nombre');

  // 5 · Mandarla a ESTUDIO
  await press(page.locator('#texGaleria [data-tex="estudio"]'));
  await page.waitForFunction(id => activeTab === 'edit' && editSteps.some(s => s.engine === 'textura' && s.params.id === id), llego.id, { timeout: 8000 });
  const estudio = await page.evaluate(() => [...document.querySelectorAll('#editLayersList .edit-layer-name')].map(n => n.textContent));
  assert.ok(estudio.includes('TEXTURA · LINO DEL PATIO'), medida + ': ESTUDIO la recibe como capa: ' + JSON.stringify(estudio));
  step(medida + ': la galería la elige, la enseña, la renombra y la manda a ESTUDIO', { hoja: hoja.hoja, capas: estudio });
  await page.evaluate(() => { const i = editSteps.findIndex(s => s.engine === 'textura'); if (i >= 0) editSteps.splice(i, 1); if (window._editRefresh) window._editRefresh(); });
  await press(page.locator('#shellModule'));
  await press(page.locator('#shellLauncher [data-module="cam"]'));
  await page.waitForFunction(() => activeTab === 'cam' && camFamily === 'ESCANER' && vid.videoWidth > 0, null, { timeout: 10000 });
  await page.waitForTimeout(500);

  // 6 · Borrarla: un toque no borra (pide confirmar); el segundo sí, y se puede deshacer
  await press(page.locator('.tex-rapidas [data-tex="galeria"]:visible, .tex-teclas [data-tex="galeria"]:visible').first());
  await page.waitForFunction(() => !document.getElementById('texGaleria').hidden, null, { timeout: 5000 });
  await press(page.locator('#texGaleria .clon-carta[data-id="' + llego.id + '"]'));
  await press(page.locator('#texGaleria [data-tex="borrar"]'));
  await page.waitForTimeout(250);
  const unToque = await page.evaluate(async () => ({ boton: document.querySelector('#texGaleria [data-tex="borrar"]').textContent, n: (await flipTexturas.list()).length }));
  await press(page.locator('#texGaleria [data-tex="borrar"]'));
  await page.waitForFunction(() => document.querySelectorAll('#texGaleria .clon-carta').length === 1, null, { timeout: 5000 });
  const borrada = await page.evaluate(async () => ({ n: (await flipTexturas.list()).length, deshacer: !document.querySelector('#texGaleria .clon-deshacer').hidden }));
  await shot('6-borrar');
  assert.ok(/¿BORRAR\?/.test(unToque.boton) && unToque.n === 2 && borrada.n === 1 && borrada.deshacer, medida + ': BORRAR pide confirmar, borra al segundo toque y deja deshacer: ' + JSON.stringify({ unToque, borrada }));
  await press(page.locator('#texGaleria [data-tex="deshacer"]'));
  await page.waitForFunction(() => document.querySelectorAll('#texGaleria .clon-carta').length === 2, null, { timeout: 5000 });
  const vuelta = await page.evaluate(async id => (await flipTexturas.list()).some(c => c.id === id && c.nombre === 'LINO DEL PATIO'), llego.id);
  assert.ok(vuelta, medida + ': DESHACER la devuelve con su nombre');
  step(medida + ': borrar con confirmación y deshacer', { boton: unToque.boton });
  await press(page.locator('#texGaleria [data-tex="cerrar"]'));

  // 7 · La LUZ: aparece (la cámara de atrás declara linterna), enciende, se apaga sola y vuelve
  const luzKey = page.locator('.esc-luz:visible').first();
  await page.waitForFunction(() => [...document.querySelectorAll('.esc-luz')].some(b => b.offsetParent), null, { timeout: 5000 });
  await press(luzKey);
  await page.waitForFunction(() => flipEscaner.luz.estado().on && window.__flipSceneCameraState.torch.slice(-1)[0] === true, null, { timeout: 5000 });
  await page.waitForTimeout(600);
  await shot('7-luz');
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

  // 8 · Al salir de ESCÁNER, el disparador vuelve a ser el de foto
  await pickCamera(page, 'CLON');
  await page.waitForTimeout(1200);
  const fuera = await page.evaluate(() => ({ rotulo: document.querySelector('[data-mode-label="foto"]').textContent, aria: document.getElementById('deckShutter').getAttribute('aria-label'), clase: document.body.classList.contains('escaner-activo') }));
  assert.ok(!/ESCANEAR/i.test(fuera.rotulo) && fuera.aria !== 'Escanear' && !fuera.clase, medida + ': fuera de ESCÁNER el disparador vuelve a ser el de foto: ' + JSON.stringify(fuera));
  assert.deepEqual(fotos, [], medida + ': ningún escaneo bajó una foto');
  assert.deepEqual(errors, [], medida + ': sin errores de página: ' + errors.join(' | '));
  return { page, context };
}

(async () => {
  const browser = await launch();
  try {
    const tel = await flujo(browser, false);
    // La galería de texturas junto a la de looks de CLON (la misma mecánica): las dos hojas en el teléfono
    if (shots) {
      const { page } = tel;
      await page.evaluate(async () => { for (const r of [clonRefs.dots(), clonRefs.dots()]) await flipClon.adopt(r); });
      await pickCamera(page, 'CLON');
      await page.waitForTimeout(700);
      await page.locator('[data-clon="galeria"]:visible').first().tap();
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(shots, 'junto-clon' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 78 });
      await page.keyboard.press('Escape');
      await pickCamera(page, 'ESCANER');
      await page.waitForTimeout(900);
      await page.locator('.tex-rapidas [data-tex="galeria"]:visible, .tex-teclas [data-tex="galeria"]:visible').first().tap();
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(shots, 'junto-texturas' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 78 });
      // y la tecla CLON de la galería: la textura pasa a ser el grano del look de CLON
      await page.locator('#texGaleria [data-tex="clon"]').tap();
      await page.waitForFunction(() => camFamily === 'CLON' && flipClon.looks().some(l => l.textura), null, { timeout: 6000 });
      step('la tecla CLON de la galería pone la textura en el look', { look: await page.evaluate(() => { const l = flipClon.looks().find(x => x.textura); return l.name + ' · ' + l.textura.nombre; }) });
    }
    await tel.context.close();
    const pc = await flujo(browser, true);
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
