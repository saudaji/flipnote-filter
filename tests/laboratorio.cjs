// ESTAMPILLAS · el laboratorio (docs/laboratorio.js): la sección propia donde se diseña una estampilla
// (o un pliego) con la imagen de la cámara, de una foto o de un video impresa dentro. Dos medidas, cada
// una a propósito, y en las dos se comprueba lo que hace una persona:
//   TELÉFONO (395 × 741 del Pixel; con FLIP_ENGINE=webkit, la pantalla de un iPhone)
//   1 · se entra por el lanzador de modos (ESTAMPILLAS), como a CÁMARA o a ESTUDIO; tapa los mandos de
//       la cámara; la cámara le llega cuadro a cuadro
//   2 · la estampilla ocupa casi toda la pantalla (área medida) y TODOS los mandos están en la franja de
//       abajo, al alcance del pulgar; de las secciones solo se ve una (la de su pestaña)
//   3 · las plantillas son miniaturas de verdad (cada una distinta); una plantilla, un juego de franjas o
//       el papel cambian la estampilla (en píxeles, con una foto quieta de fuente)
//   4 · tocar un texto de la estampilla lo escribe ahí mismo (y en el teléfono el campo va arriba, fuera
//       del teclado); tocar la mesa esconde los mandos y la estampilla crece
//   5 · PLIEGO: 2, 4 y la HOJA de 6 con su papel común; cada estampilla con su texto; tocar elige
//   6 · la colección: guardar, abrir, persistir al recargar; BORRAR pide dos toques (nada se va solo);
//       un diseño guardado va a la cámara (PRINT · TUYA, que lo pinta) y a ESTUDIO (capa ETIQUETA)
//   7 · DISEÑAR en el panel de PRINT abre el laboratorio con la estampilla de fábrica puesta
//   8 · foto (JPG a 2400 de lado, con la estampilla) y video (con cuadros) por las vías de la app
//   COMPUTADORA (1280 × 800, ratón y teclado)
//   9 · las columnas a los lados con todas las secciones a la vista y los textos en campos; la
//       estampilla al centro y grande
//  10 · escribir con el teclado (sobre la estampilla y en su campo); ⌘/Ctrl+Z deshace y ⇧⌘Z rehace;
//       las flechas pasan de una estampilla a otra
//  11 · el pliego se arma arrastrando: una estampilla sobre otra las cambia de sitio; una plantilla
//       soltada sobre una estampilla se le pone a ella
//  12 · sin errores de página, y lo que cuesta un cuadro (una estampilla y la hoja de 6) en esta máquina
//   FLIP_URL=http://127.0.0.1:8760 node tests/laboratorio.cjs [--shots carpeta]      (FLIP_ENGINE=webkit para Safari)
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, openFlip, probe, ENGINE } = require('./lib/harness.cjs');

const at = process.argv.indexOf('--shots');
const shots = at >= 0 ? path.resolve(process.argv[at + 1]) : '';
if (shots) fs.mkdirSync(shots, { recursive: true });
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'flip-laboratorio-'));
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const WK = ENGINE === 'webkit';
// Con la sesión de la Mac bloqueada el WebKit de Playwright no acepta toques («html intercepts pointer
// events»): ahí se manda el clic, o los eventos de puntero, al elemento.
const tap = (page, selector) => WK ? page.locator(selector).first().dispatchEvent('click') : page.locator(selector).first().click();
async function pointer(page, path2) {
  if (!WK) {
    const [x0, y0] = path2[0];
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    for (const [x, y] of path2.slice(1)) await page.mouse.move(x, y, { steps: 4 });
    await page.mouse.up();
    return;
  }
  await page.evaluate(pts => {
    const c = document.getElementById('labCanvas'), ev = (type, [x, y]) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y }));
    ev('pointerdown', pts[0]);
    for (let i = 1; i < pts.length; i++) for (let k = 1; k <= 4; k++) ev('pointermove', [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k / 4, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k / 4]);
    ev('pointerup', pts[pts.length - 1]);
  }, path2);
}
const tapAt = (page, x, y) => pointer(page, [[x, y]]);
const center = r => [r.x + r.w / 2, r.y + r.h / 2];
const frames = async (page, n = 4) => { const f0 = await page.evaluate(() => flipLab.state().frames); await page.waitForFunction(f => flipLab.state().frames >= f, f0 + n, { timeout: 15000 }); };
const lab = page => page.evaluate(() => flipLab.state());

// En la página: una vista chica de la estampilla para comparar, y una foto de prueba.
const KIT = () => {
  window.LabKit = {
    snap() {
      const c = document.getElementById('labCanvas'), s = document.createElement('canvas'); s.width = 48; s.height = 64;
      s.getContext('2d').drawImage(c, 0, 0, 48, 64);
      return Array.from(s.getContext('2d').getImageData(0, 0, 48, 64).data);
    },
    diff(a, b) { let s = 0, n = 0; for (let i = 0; i < a.length; i += 4) { s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); n += 3; } return +(s / n).toFixed(2); },
    thumbs() { return [...document.querySelectorAll('#labEstampillas .lab-thumb canvas')].map(c => { const s = document.createElement('canvas'); s.width = 24; s.height = 30; s.getContext('2d').drawImage(c, 0, 0, 24, 30); return Array.from(s.getContext('2d').getImageData(0, 0, 24, 30).data); }); },
    photo() {
      const c = document.createElement('canvas'); c.width = 960; c.height = 1280;
      const g = c.getContext('2d'), grad = g.createLinearGradient(0, 0, 960, 1280);
      grad.addColorStop(0, '#20304a'); grad.addColorStop(0.5, '#d8a050'); grad.addColorStop(1, '#f4ead0');
      g.fillStyle = grad; g.fillRect(0, 0, 960, 1280);
      g.fillStyle = '#fff6e0'; g.beginPath(); g.arc(480, 560, 260, 0, 7); g.fill();
      g.fillStyle = '#2a1c14'; g.beginPath(); g.arc(390, 500, 34, 0, 7); g.arc(570, 500, 34, 0, 7); g.fill();
      g.lineWidth = 26; g.strokeStyle = '#a02830'; g.beginPath(); g.arc(480, 600, 120, 0.2, Math.PI - 0.2); g.stroke();
      return c.toDataURL('image/png');
    },
  };
};
const visible = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s)].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; }).length, sel);

(async () => {
  const browser = await launch();
  const contexts = [];
  try {
    // ════════════ TELÉFONO ════════════
    const { context, page, errors } = await openFlip(browser, { boot: !WK, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 } });
    contexts.push(context);
    if (WK) { await tap(page, '#btnSplashOriginal'); await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 }); }
    await page.evaluate(() => { try { localStorage.removeItem('flip.estampillas.lab'); localStorage.removeItem('flip.estampillas.coleccion'); localStorage.removeItem('flip.estampillas.camara'); } catch (_) {} });
    const vw = await page.evaluate(() => [innerWidth, innerHeight]);
    const enterLab = async () => { await tap(page, '#shellModule'); await page.waitForTimeout(250); await tap(page, '#shellLauncher [data-module="estampillas"]'); await page.waitForFunction(() => window.flipLab && flipLab.active, null, { timeout: 10000 }); await frames(page, 6); };

    // ── 1 · Entrar por el lanzador ──
    await tap(page, '#shellModule');
    await page.waitForTimeout(250);
    const card = await page.evaluate(() => { const el = document.querySelector('#shellLauncher [data-module="estampillas"]'); return el ? el.textContent.replace(/\s+/g, ' ').trim() : ''; });
    assert.ok(/ESTAMPILLAS/.test(card), 'el lanzador tiene la tarjeta ESTAMPILLAS: ' + card);
    await tap(page, '#shellLauncher [data-module="estampillas"]');
    await page.waitForFunction(() => window.flipLab && flipLab.active, null, { timeout: 10000 });
    await frames(page, 8);
    await page.evaluate(KIT);
    const entered = await page.evaluate(() => {
      // (modulos v137: tapa la tira de cámaras; el disparador que queda a la vista es el de la botonera común)
      const looks = document.getElementById('deckGroups'), r = looks && looks.getBoundingClientRect();
      const over = r && r.width ? document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) : null;
      const tapa = !over || !!over.closest('#labEstampillas, #modeDeck') || getComputedStyle(looks).visibility === 'hidden';
      return { modulo: flipShell.module(), tapa, boton: !!document.getElementById('deckShutter').closest('#modeDeck'), fuente: flipLab.state().fuente, ancho: flipLab.state().ancho };
    });
    assert.deepEqual(entered, { modulo: 'estampillas', tapa: true, boton: true, fuente: 'cam', ancho: false }, 'el laboratorio, abierto, tapa la cámara, lee de ella y lleva la botonera común');
    step('1 · se entra por el lanzador; tapa los mandos de la cámara; le llegan cuadros de la cámara', { tarjeta: card, ...entered });

    // ── 2 · La estampilla grande; los mandos abajo; una sección cada vez ──
    const geo = await page.evaluate(() => {
      const R = flipLab.rects()[0], H = innerHeight, W = innerWidth;
      const ctrls = [...document.querySelectorAll('#labEstampillas button, #labEstampillas input')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 0 && r.left < W; });
      const tops = ctrls.map(el => el.getBoundingClientRect().top);
      return { area: +(R.w * R.h / (W * H)).toFixed(3), alto: +(R.h / H).toFixed(3), mandos: ctrls.length, arribaDelMando: +(Math.min(...tops) / H).toFixed(3), secciones: [...document.querySelectorAll('#labEstampillas .lab-sec')].filter(s => s.getBoundingClientRect().height > 0).length };
    });
    assert.ok(geo.area > 0.34 && geo.alto > 0.58, 'la estampilla ocupa casi toda la pantalla: ' + JSON.stringify(geo));
    assert.ok(geo.arribaDelMando > 0.7, 'todos los mandos en la franja de abajo (pulgar): ' + JSON.stringify(geo));
    assert.equal(geo.secciones, 1, 'de las secciones solo se ve la de su pestaña');
    step('2 · estampilla a casi toda la pantalla; mandos solo abajo; una sección a la vista', geo);
    if (shots) await page.screenshot({ path: path.join(shots, 'tel-1-plantilla.jpg'), type: 'jpeg', quality: 80, scale: 'css' });

    // ── 3 · Plantillas, franjas, papel (con una foto quieta de fuente) ──
    const png = path.join(out, 'foto-prueba.png');
    fs.writeFileSync(png, Buffer.from((await page.evaluate(() => LabKit.photo())).split(',')[1], 'base64'));
    await page.locator('#labEstampillas input[type="file"]').setInputFiles(png);
    await page.waitForFunction(() => flipLab.state().fuente === 'foto', null, { timeout: 10000 });
    await frames(page, 45);   // (los niveles de la imagen se asientan poco a poco al cambiar de fuente)
    const thumbs = await page.evaluate(() => { const t = LabKit.thumbs(); let min = 1e9; for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) min = Math.min(min, LabKit.diff(t[i], t[j])); const flat = t.map(a => { let lo = 255, hi = 0; for (let i = 0; i < a.length; i += 4) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); } return hi - lo; }); return { n: t.length, minDif: min, minContraste: Math.min(...flat) }; });
    assert.ok(thumbs.n === 7 && thumbs.minDif > 4 && thumbs.minContraste > 80, 'siete miniaturas de verdad, distintas entre sí: ' + JSON.stringify(thumbs));
    const change = async (sel, settle = 8) => { const a = await page.evaluate(() => LabKit.snap()); await tap(page, sel); await frames(page, settle); const b = await page.evaluate(() => LabKit.snap()); return page.evaluate(([x, y]) => LabKit.diff(x, y), [a, b]); };
    const still = await page.evaluate(async () => { const a = LabKit.snap(); await new Promise(r => setTimeout(r, 400)); return LabKit.diff(a, LabKit.snap()); });
    const dSol = await change('#labEstampillas .lab-thumb[data-val="SOL"]');
    await tap(page, '#labEstampillas .lab-tab[data-tab="color"]');
    const secColor = await visible(page, '#labEstampillas .lab-sec[data-sec="color"] .lab-chip');
    const dNeon = await change('#labEstampillas [data-lab="paleta"][data-val="NEON"]');
    await tap(page, '#labEstampillas .lab-tab[data-tab="papel"]');
    const dNegro = await change('#labEstampillas [data-lab="papel"][data-val="NEGRO"]');
    const d3 = (await lab(page)).design.stamps[0];
    assert.deepEqual([d3.plantilla, d3.paleta, d3.papel], ['SOL', 'NEON', 'NEGRO'], 'lo tocado queda en el diseño');
    assert.ok(still < 1.5 && dSol > 6 && dNeon > 4 && dNegro > 6, 'cada cambio se ve (y quieta no se mueve): ' + JSON.stringify({ still, dSol, dNeon, dNegro }));
    assert.equal(secColor, 5, 'la pestaña COLOR enseña sus cinco juegos');
    step('3 · miniaturas de verdad; plantilla, franjas y papel cambian la estampilla', { ...thumbs, quieta: still, sol: dSol, neon: dNeon, negro: dNegro });
    if (shots) await page.screenshot({ path: path.join(shots, 'tel-2-papel-negro.jpg'), type: 'jpeg', quality: 80, scale: 'css' });

    // ── 4 · Escribir sobre la estampilla; la mesa esconde los mandos ──
    await tap(page, '#labEstampillas [data-lab="papel"][data-val="CREMA"]');
    await tap(page, '#labEstampillas .lab-tab[data-tab="plantilla"]');
    await tap(page, '#labEstampillas .lab-thumb[data-val="DIAGONAL"]');
    await frames(page, 6);
    await tapAt(page, ...center(await page.evaluate(() => flipLab.textBox('nombre'))));
    await page.waitForSelector('#labEstampillas .lab-editor', { timeout: 5000 });
    const ed = await page.evaluate(() => { const el = document.querySelector('#labEstampillas .lab-editor'), r = el.getBoundingClientRect(), s = document.querySelector('#labEstampillas .lab-stage').getBoundingClientRect(); return { valor: el.value, arriba: +(r.top - s.top).toFixed(0), foco: document.activeElement === el }; });
    await page.locator('#labEstampillas .lab-editor').fill('Lumenta');
    await frames(page, 4);
    if (shots) await page.screenshot({ path: path.join(shots, 'tel-3-escribir.jpg'), type: 'jpeg', quality: 80, scale: 'css' });
    await page.locator('#labEstampillas .lab-editor').press('Enter');
    const nombre = (await lab(page)).design.stamps[0].nombre;
    assert.ok(ed.foco && ed.arriba < 20 && ed.valor === 'Flipcolor' && nombre === 'Lumenta', 'tocar el nombre lo escribe ahí mismo: ' + JSON.stringify({ ...ed, nombre }));
    const before = await page.evaluate(() => flipLab.rects()[0]);
    const mesa = await page.evaluate(() => { const s = document.querySelector('#labEstampillas .lab-stage').getBoundingClientRect(); return [s.x + 6, s.y + 6]; });
    await tapAt(page, ...mesa);
    await frames(page, 4);
    const clean = await page.evaluate(() => ({ limpio: flipLab.state().limpio, alto: flipLab.rects()[0].h, mandos: document.querySelector('#labEstampillas .lab-dock').getBoundingClientRect().height }));
    if (shots) await page.screenshot({ path: path.join(shots, 'tel-4-pantalla-grande.jpg'), type: 'jpeg', quality: 80, scale: 'css' });
    await tapAt(page, ...mesa);
    await frames(page, 4);
    assert.ok(clean.limpio && clean.mandos === 0 && clean.alto > before.h * 1.15 && !(await lab(page)).limpio, 'la mesa esconde los mandos y la estampilla crece: ' + JSON.stringify({ antes: before.h, ...clean }));
    step('4 · el texto se escribe sobre la estampilla (campo arriba, fuera del teclado); la mesa da la pantalla grande', { ...ed, nombre, alto: [Math.round(before.h), Math.round(clean.alto)] });

    // ── 5 · Pliegos ──
    await tap(page, '#labEstampillas .lab-tab[data-tab="pliego"]');
    await tap(page, '#labEstampillas [data-lab="pliego"][data-val="2"]');
    await frames(page, 4);
    const n2 = (await page.evaluate(() => flipLab.rects())).length;
    await tap(page, '#labEstampillas [data-lab="pliego"][data-val="4"]');
    await frames(page, 4);
    const r4 = await page.evaluate(() => flipLab.rects());
    await tapAt(page, ...center(r4[3]));
    const sel = (await lab(page)).design.sel;
    await tap(page, '#labEstampillas [data-lab="pliego"][data-val="HOJA"]');
    await frames(page, 8);
    const hoja = await lab(page);
    const names = hoja.design.stamps.map(s => s.nombre);
    assert.ok(n2 === 2 && r4.length === 4 && sel === 3 && hoja.design.stamps.length === 6 && new Set(names).size === 6, 'pliegos de 2, 4 y la hoja de 6, cada una con su texto: ' + JSON.stringify({ n2, n4: r4.length, sel, names }));
    step('5 · pliegos de 2 y 4 y la hoja de 6; tocar elige; cada una con su texto', { n2, n4: r4.length, elegida: sel, hoja: names });
    if (shots) await page.screenshot({ path: path.join(shots, 'tel-5-hoja.jpg'), type: 'jpeg', quality: 80, scale: 'css' });

    // ── 6 · La colección ──
    await tap(page, '#labSave');
    await tap(page, '#labEstampillas [data-lab="pliego"][data-val="1"]');
    await tap(page, '#labSave');
    assert.equal((await lab(page)).coleccion, 2, 'dos diseños guardados');
    await tap(page, '#labCole');
    await page.waitForFunction(() => document.querySelectorAll('#labColeGrid canvas').length === 2, null, { timeout: 5000 });
    await page.waitForFunction(() => [...document.querySelectorAll('#labColeGrid canvas')].every(c => c.dataset.papel === 'fisico'), null, { timeout: 15000 });
    if (shots) await page.screenshot({ path: path.join(shots, 'tel-6-coleccion.jpg'), type: 'jpeg', quality: 80, scale: 'css' });
    const inked = await page.evaluate(() => [...document.querySelectorAll('#labColeGrid canvas')].map(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 16) s += d[i]; return Math.round(s / (d.length / 16)); }));
    // (la segunda de la lista es la hoja, guardada primero)
    await tap(page, '#labColeGrid .lab-item:nth-child(2) canvas');
    await page.waitForFunction(() => !document.querySelector('#labColeSheet').classList.contains('is-open'), null, { timeout: 5000 });
    const reopened = (await lab(page)).design.pliego;
    await tap(page, '#labCole');
    await page.waitForFunction(() => document.querySelectorAll('#labColeGrid canvas').length === 2, null, { timeout: 5000 });
    await tap(page, '#labColeGrid .lab-item:nth-child(1) [data-cole="borrar"]');
    const afterOne = (await lab(page)).coleccion;
    await tap(page, '#labColeClose');
    assert.ok(inked.every(v => v > 25) && reopened === 'HOJA' && afterOne === 2, 'la colección se ve, se abre, y un toque de BORRAR no borra: ' + JSON.stringify({ inked, reopened, afterOne }));
    // al recargar: el diseño y la colección siguen
    await page.reload();
    if (WK) await tap(page, '#btnSplashOriginal'); else await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
    await enterLab();
    await page.evaluate(KIT);
    const kept = await lab(page);
    assert.ok(kept.coleccion === 2 && kept.design.pliego === 'HOJA', 'al recargar siguen el diseño y la colección: ' + JSON.stringify({ c: kept.coleccion, p: kept.design.pliego }));
    // a la cámara: PRINT · TUYA pinta el diseño
    await tap(page, '#labCole');
    await page.waitForFunction(() => document.querySelectorAll('#labColeGrid canvas').length === 2, null, { timeout: 5000 });
    await tap(page, '#labColeGrid .lab-item:nth-child(2) [data-cole="camara"]');
    await page.waitForFunction(() => !flipLab.active && camFamily === 'PRENSA' && camVariant === 'MIA', null, { timeout: 10000 });
    await page.waitForFunction(() => flipEstampilla.state().via === 'tuya', null, { timeout: 10000 });
    const cam = await page.evaluate(() => ({ modulo: flipShell.module(), variante: camFamily + '·' + camVariant, rotulo: (_getCamFamilyConfig('PRENSA').variants.find(v => v.id === 'MIA') || {}).label, via: flipEstampilla.state().via }));
    // a ESTUDIO: una capa ETIQUETA con la imagen impresa en sus tintas
    await enterLab();
    await tap(page, '#labCole');
    await page.waitForFunction(() => document.querySelectorAll('#labColeGrid canvas').length === 2, null, { timeout: 5000 });
    const layers0 = await page.evaluate(() => editSteps.length);
    await tap(page, '#labColeGrid .lab-item:nth-child(1) [data-cole="estudio"]');
    await page.waitForFunction(n => editSteps.length === n + 1 && !flipLab.active, layers0, { timeout: 10000 });
    const estudio = await page.evaluate(() => { const s = editSteps[editSteps.length - 1]; return { modulo: flipShell.module(), motor: s.engine, impresion: s.params.impresion, foto: s.params.foto }; });
    assert.deepEqual(cam, { modulo: 'cam', variante: 'PRENSA·MIA', rotulo: 'TUYA', via: 'tuya' }, 'el diseño va a la cámara y PRINT · TUYA lo pinta');
    assert.deepEqual(estudio, { modulo: 'edit', motor: 'etiqueta', impresion: 'TINTAS', foto: 'SI' }, 'y a ESTUDIO como capa ETIQUETA');
    step('6 · colección: guarda, se ve, abre, sigue al recargar, BORRAR pide dos toques; a la cámara (TUYA) y a ESTUDIO (ETIQUETA)', { cam, estudio });

    // ── 7 · DISEÑAR desde el panel de PRINT ──
    await page.evaluate(() => { _setCamFamily('PRENSA'); camVariant = 'INK'; _applyCamState(); });
    await page.locator('#stampLab').dispatchEvent('click');
    await page.waitForFunction(() => window.flipLab && flipLab.active, null, { timeout: 10000 });
    const fab = (await lab(page)).design;
    assert.deepEqual([fab.pliego, fab.stamps[0].plantilla, fab.stamps[0].papel, fab.stamps[0].nombre], ['1', 'CURVA', 'NEGRO', 'Nocturna'], 'DISEÑAR abre la NEGRA de fábrica');
    step('7 · DISEÑAR (panel de PRINT) abre el laboratorio con la de fábrica', { plantilla: fab.stamps[0].plantilla, papel: fab.stamps[0].papel, nombre: fab.stamps[0].nombre });

    // ── 8 · Foto y video ──
    await page.locator('#labEstampillas input[type="file"]').setInputFiles(png);
    await page.waitForFunction(() => flipLab.state().fuente === 'foto', null, { timeout: 10000 });
    await page.evaluate(() => flipPapel.luz({ az: 220, el: 28 }));
    await frames(page, 16);
    const vistaFoto = await page.evaluate(() => LabKit.snap());
    const download = async (action, name) => {
      const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), action()]);
      const target = path.join(out, name + path.extname(file.suggestedFilename()));
      await file.saveAs(target);
      return target;
    };
    // (modulos v137: la foto y el video, con la botonera común: la mascota y FOTO/VIDEO, como en todos los módulos)
    assert.ok(await page.locator('#modeDeck #deckShutter').isVisible() && !(await page.locator('#labShutter').isVisible()), 'el disparador de ESTAMPILLAS es el de todos');
    const jpg = await download(() => tap(page, '#deckShutter'), 'estampilla-foto');
    const photo = await page.evaluate(async ({ b64, vista }) => {
      const bm = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/jpeg' }));
      const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const g = c.getContext('2d'); g.drawImage(bm, 0, 0);
      const lumas = (x, y, w, h) => { const d = g.getImageData(x, y, w, h).data, out = []; for (let i = 0; i < d.length; i += 16) out.push((d[i] + d[i + 1] + d[i + 2]) / 3); return out.sort((a, b) => a - b); };
      const corner = lumas(0, 0, 20, 20), mid = lumas(bm.width * 0.2, bm.height * 0.1, bm.width * 0.6, bm.height * 0.5);
      // (en la mesa, oscuro; en la estampilla, del papel o la letra clara a la tinta oscura: mucho contraste)
      const thumb = document.createElement('canvas'); thumb.width = 48; thumb.height = 64;
      const tg = thumb.getContext('2d'); tg.drawImage(bm, 0, 0, 48, 64);
      const visor = LabKit.diff(vista, tg.getImageData(0, 0, 48, 64).data);
      return { w: bm.width, h: bm.height, visor, esquina: Math.round(corner[corner.length >> 1]), contraste: Math.round(mid[Math.floor(mid.length * 0.95)] - mid[Math.floor(mid.length * 0.05)]) };
    }, { b64: fs.readFileSync(jpg).toString('base64'), vista: vistaFoto });
    assert.ok(Math.max(photo.w, photo.h) === 2400 && photo.esquina < 30 && photo.contraste > 120 && photo.visor < 8, 'la foto sale grande, con la estampilla sobre la mesa: ' + JSON.stringify(photo));
    await tap(page, '#deckModeSwitch');
    await tap(page, '#deckShutter');
    await page.waitForFunction(() => flipLab.state().recording, null, { timeout: 10000 });
    await page.waitForTimeout(2200);
    const clip = await download(() => tap(page, '#deckShutter'), 'estampilla-video');
    const info = probe(clip), v = info.streams.find(s => s.codec_type === 'video');
    assert.ok(v && v.width > 0 && +v.nb_read_frames > 10, 'el video sale con cuadros: ' + JSON.stringify(v));
    await page.waitForFunction(() => !flipLab.state().recording, null, { timeout: 10000 });
    await tap(page, '#deckModeSwitch');
    step('8 · foto y video por las vías de la app', { foto: photo, video: { w: v.width, h: v.height, cuadros: +v.nb_read_frames, s: +(+info.format.duration).toFixed(2) } });

    // ── Una estampilla y una hoja de seis, con la misma luz y un horneado por diseño ──
    const paper = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 840; c.height = 1080;
      const g = c.getContext('2d', { willReadFrequently: true });
      const templates = ['DIAGONAL', 'ESCALON', 'SOL', 'HORIZONTE', 'ESPACIO', 'PRISMA'];
      const stamps = templates.map((plantilla, i) => ({ ...flipEtiqueta.defaults(), plantilla, seed: 62 + i, desgaste: 0, foto: 'NO' }));
      const probe = pliego => {
        const d = { pliego, stamps }, n0 = flipPapel.state().horneado.n;
        flipPapel.luz({ az: 40, el: 24 });
        const L = flipLab.paint(g, c.width, c.height, d, null);
        const R = L.rects[0], x = Math.round(R.x + R.w * 0.37), y = Math.round(R.y + R.h * 0.37);
        const ht = flipPapel.textura('alt', [x, y, 36, 36]), nr = flipPapel.textura('nrm', [x, y, 36, 36]);
        const values = new Set(), da = g.getImageData(x, y, 36, 36).data;
        let pendiente = 0, vecino = 0, lejano = 0;
        for (let i = 0; i < ht.data.length; i += 4) {
          const h = 256 * ht.data[i] + ht.data[i + 1];
          values.add(h);
          if ((i / 4) % 36 < 35) vecino += Math.abs(h - 256 * ht.data[i + 4] - ht.data[i + 5]);
          const j = (i + 4 * 379) % ht.data.length;
          lejano += Math.abs(h - 256 * ht.data[j] - ht.data[j + 1]);
          pendiente += Math.hypot(nr.data[i] - 128, nr.data[i + 1] - 128);
        }
        flipLab.paint(g, c.width, c.height, d, null);
        const quieta = LabKit.diff(da, g.getImageData(x, y, 36, 36).data);
        flipPapel.luz({ az: 220, el: 24 });
        flipLab.paint(g, c.width, c.height, d, null);
        const luz = LabKit.diff(da, g.getImageData(x, y, 36, 36).data);
        let agujeros = null;
        if (L.sheet) {
          const S = L.sheet, u = Math.min(R.w, R.h) / 100;
          const sy = S.h / Math.max(3, Math.round(S.h / (5.6 * u)));
          const p = flipPapel.textura('alt', [Math.round(S.x + R.w), Math.round(S.y + 2 * sy), 1, 1]);
          const q = flipPapel.textura('alt', [Math.round(S.x + R.w + sy * 0.49), Math.round(S.y + 2 * sy), 1, 1]);
          agujeros = [p.data[2], q.data[2]];
        }
        return { horneados: flipPapel.state().horneado.n - n0, via: flipPapel.state().via, alturas: values.size, pendiente: +(pendiente / (36 * 36)).toFixed(2), fibra: +(vecino / lejano).toFixed(2), quieta, luz, agujeros };
      };
      flipPapel.olvidar();
      return [probe('1'), probe('HOJA')];
    });
    for (const p of paper) assert.ok(p.horneados === 1 && p.via === 'laboratorio' && p.alturas > 140 && p.pendiente > 0.5 && p.fibra < 0.95 && p.quieta === 0 && p.luz > 0.35, JSON.stringify(p));
    assert.ok(paper[1].agujeros[0] < 25 && paper[1].agujeros[1] > 230, 'los agujeros perforan el papel continuo: ' + JSON.stringify(paper[1]));
    step('relieve, luz estable y perforaciones reales, con un horneado por objeto', paper);

    // ── Costo estabilizado (teléfono): una estampilla y la hoja ──
    const cost = await page.evaluate(async () => {
      const med = a => { a.sort((x, y) => x - y); return +a[a.length >> 1].toFixed(2); };
      const view = document.getElementById('labCanvas'), c = document.createElement('canvas'); c.width = view.width; c.height = view.height;
      const g = c.getContext('2d'), src = camSourceForEngines().source || vid;
      const run = async d => {
        for (let i = 0; i < 35; i++) { await new Promise(requestAnimationFrame); flipLab.paint(g, c.width, c.height, d, src, { live: true }); }
        const ms = [];
        for (let i = 0; i < 20; i++) { const t0 = performance.now(); flipLab.paint(g, c.width, c.height, d, src, { live: true }); g.getImageData(0, 0, 1, 1); ms.push(performance.now() - t0); }
        return med(ms);
      };
      const d = flipLab.state().design;
      return { lienzo: c.width + '×' + c.height, una: await run({ ...d, pliego: '1' }), hoja: await run({ ...d, pliego: 'HOJA' }) };
    });
    step('ms por cuadro en esta máquina (con lectura, cámara)', cost);
    assert.deepEqual(errors, [], 'sin errores de página (teléfono)');

    // ════════════ COMPUTADORA ════════════
    const desk = await openFlip(browser, { desktop: true, boot: !WK, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    contexts.push(desk.context);
    const dp = desk.page;
    if (WK) { await tap(dp, '#btnSplashOriginal'); await dp.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 }); }
    await dp.evaluate(() => { try { localStorage.removeItem('flip.estampillas.lab'); } catch (_) {} });
    await tap(dp, '#shellModule');
    await dp.waitForTimeout(250);
    await tap(dp, '#shellLauncher [data-module="estampillas"]');
    await dp.waitForFunction(() => window.flipLab && flipLab.active, null, { timeout: 10000 });
    await frames(dp, 8);
    await dp.evaluate(KIT);

    // ── 9 · Columnas a los lados; la estampilla al centro ──
    const dgeo = await dp.evaluate(() => {
      const R = flipLab.rects()[0], s = document.querySelector('#labEstampillas .lab-stage').getBoundingClientRect();
      const secs = [...document.querySelectorAll('#labEstampillas .lab-sec')].filter(x => x.getBoundingClientRect().height > 0).map(x => x.dataset.sec);
      const izq = document.querySelector('#labEstampillas .lab-izq').getBoundingClientRect(), der = document.querySelector('#labEstampillas .lab-der').getBoundingClientRect();
      return { ancho: flipLab.state().ancho, secciones: secs.length, campos: document.querySelectorAll('#labEstampillas .lab-campos [data-campo]').length, centrada: +Math.abs((R.x + R.w / 2) - (s.x + s.width / 2)).toFixed(1), alto: +(R.h / s.height).toFixed(3), lados: izq.right <= s.left + 1 && der.left >= s.right - 1, pestañas: document.querySelector('#labEstampillas .lab-tabs').getBoundingClientRect().height };
    });
    assert.ok(dgeo.ancho && dgeo.secciones === 7 && dgeo.campos === 7 && dgeo.centrada < 3 && dgeo.alto > 0.85 && dgeo.lados && dgeo.pestañas === 0, 'computadora: la estampilla al centro, los mandos a los lados: ' + JSON.stringify(dgeo));
    step('9 · computadora: estampilla al centro y grande; todas las secciones y los textos a los lados', dgeo);
    if (shots) await dp.screenshot({ path: path.join(shots, 'pc-1-una.jpg'), type: 'jpeg', quality: 80, scale: 'css' });

    // ── 10 · Teclado: escribir, deshacer, rehacer, flechas ──
    await tapAt(dp, ...center(await dp.evaluate(() => flipLab.textBox('numero'))));
    await dp.waitForSelector('#labEstampillas .lab-editor', { timeout: 5000 });
    const over = await dp.evaluate(() => { const r = document.querySelector('#labEstampillas .lab-editor').getBoundingClientRect(), b = flipLab.textBox('numero'); return Math.abs(r.left - b.x) < 6 && Math.abs(r.top - b.y) < 6; });
    await dp.keyboard.press('ControlOrMeta+a');
    await dp.keyboard.type('X-99');
    await dp.keyboard.press('Enter');
    await dp.locator('#labEstampillas .lab-campos [data-campo="nombre"]').focus();
    await dp.keyboard.press('ControlOrMeta+a');
    await dp.keyboard.type('Brisa');
    await dp.evaluate(() => document.activeElement.blur());
    await dp.waitForTimeout(900);   // (lo escrito de corrido es un solo cambio; el siguiente empieza otro)
    const typed = (await dp.evaluate(() => flipLab.state().design.stamps[0]));
    await dp.keyboard.press('ControlOrMeta+z');
    const undone = (await dp.evaluate(() => flipLab.state().design.stamps[0]));
    await dp.keyboard.press('ControlOrMeta+z');
    const undone2 = (await dp.evaluate(() => flipLab.state().design.stamps[0]));
    await dp.keyboard.press('ControlOrMeta+Shift+z');
    const redone = (await dp.evaluate(() => flipLab.state().design.stamps[0]));
    assert.ok(over, 'el campo se abre encima del texto tocado');
    assert.deepEqual([typed.numero, typed.nombre], ['X-99', 'Brisa'], 'lo escrito con el teclado llega a la estampilla');
    assert.deepEqual([undone.nombre, undone.numero, undone2.numero, redone.numero, redone.nombre], ['Flipcolor', 'X-99', 'T-120', 'X-99', 'Flipcolor'], 'deshacer y rehacer, paso a paso');
    await tap(dp, '#labEstampillas [data-lab="pliego"][data-val="4"]');
    await frames(dp, 6);
    await dp.keyboard.press('ArrowRight'); await dp.keyboard.press('ArrowRight');
    const arrows = (await dp.evaluate(() => flipLab.state().design.sel));
    assert.equal(arrows, 2, 'las flechas pasan de una estampilla a otra');
    step('10 · teclado: escribir sobre la estampilla y en su campo; deshacer y rehacer; flechas', { encima: over, escrito: [typed.numero, typed.nombre], deshecho: [undone.nombre, undone2.numero], rehecho: redone.numero, elegida: arrows });

    // ── 11 · Arrastrar: cambiar de sitio; soltar una plantilla sobre una estampilla ──
    const r = await dp.evaluate(() => flipLab.rects());
    const n0 = (await dp.evaluate(() => flipLab.state().design.stamps.map(s => s.nombre)));
    const [ax, ay] = center(r[0]), [bx, by] = center(r[3]);
    if (shots && !WK) {
      await dp.mouse.move(ax, ay); await dp.mouse.down(); await dp.mouse.move((ax + bx) / 2 + 40, (ay + by) / 2 + 30, { steps: 6 }); await dp.mouse.move(bx - 20, by - 10, { steps: 6 });
      await frames(dp, 3);
      await dp.screenshot({ path: path.join(shots, 'pc-2-arrastrar.jpg'), type: 'jpeg', quality: 80, scale: 'css' });
      await dp.mouse.move(bx, by, { steps: 2 }); await dp.mouse.up();
    } else await pointer(dp, [[ax, ay], [(ax + bx) / 2, (ay + by) / 2], [bx, by]]);
    const n1 = (await dp.evaluate(() => flipLab.state().design.stamps.map(s => s.nombre)));
    assert.deepEqual([n1[0], n1[3]], [n0[3], n0[0]], 'arrastrar una sobre otra las cambia de sitio: ' + JSON.stringify({ n0, n1 }));
    const p2 = (await dp.evaluate(() => flipLab.state().design.stamps[2].plantilla));
    const [cx2, cy2] = center(r[2]);
    if (!WK) await dp.locator('#labEstampillas .lab-thumb[data-val="PRISMA"]').dragTo(dp.locator('#labCanvas'), { targetPosition: await dp.evaluate(([x, y]) => { const c = document.getElementById('labCanvas').getBoundingClientRect(); return { x: x - c.left, y: y - c.top }; }, [cx2, cy2]) });
    else await dp.evaluate(([x, y]) => {
      const src = document.querySelector('#labEstampillas .lab-thumb[data-val="PRISMA"]'), c = document.getElementById('labCanvas'), dt = new DataTransfer();
      src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      c.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
      c.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
      src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    }, [cx2, cy2]);
    await frames(dp, 4);
    const after = await dp.evaluate(() => flipLab.state().design);
    assert.ok(after.stamps[2].plantilla === 'PRISMA' && p2 !== 'PRISMA' && after.sel === 2, 'una plantilla soltada sobre una estampilla se le pone a ella: ' + JSON.stringify({ antes: p2, despues: after.stamps[2].plantilla, sel: after.sel }));
    step('11 · el pliego se arma arrastrando: cambiar de sitio y soltar una plantilla encima', { antes: n0, despues: n1, plantilla: [p2, after.stamps[2].plantilla] });
    if (shots) {
      await tap(dp, '#labEstampillas [data-lab="pliego"][data-val="HOJA"]');
      await frames(dp, 8);
      await dp.screenshot({ path: path.join(shots, 'pc-3-hoja.jpg'), type: 'jpeg', quality: 80, scale: 'css' });
    }
    assert.deepEqual(desk.errors, [], 'sin errores de página (computadora)');
    step('capturas' + (shots ? ' en ' + shots : ': sin --shots'));
    console.log('PASS · laboratorio (' + ENGINE + ') · ms ' + JSON.stringify(cost));
  } finally {
    for (const c of contexts) await c.close().catch(() => {});
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
