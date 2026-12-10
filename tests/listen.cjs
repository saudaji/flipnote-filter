// Cámaras que escuchan: lo que tiene que seguir siendo verdad.
//   · apagada, la cámara pinta igual que siempre;
//   · encendida, el bajo mueve el mando de la cámara mientras se pinta el cuadro (el visor cambia)
//     y el mando vuelve a su valor: lo que el usuario dejó en AJUSTES ni cambia ni se guarda movido;
//   · la foto sale con la modulación (pasa por el mismo camino);
//   · una cámara sin mando que mover no rompe nada y lo dice;
//   · AL GOLPE: el disparador cierra el ojo y espera; la foto sale con el siguiente golpe, una por
//     toque, y si no llega ninguno sale sola a los 2,5 s;
//   · con el micrófono de verdad (el falso de Chrome pita cada segundo) el oído mide algo;
//   · se enciende en dos toques desde la tecla de la cámara puesta.
//   FLIP_URL=http://127.0.0.1:8760 node tests/listen.cjs
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, abreVariantes, aLaVista } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
// Huella del visor: suma de diferencias entre vecinos (cuánto «bloque» tiene la imagen).
const print = page => page.evaluate(() => {
  const g = document.createElement('canvas'); g.width = 96; g.height = 72;
  const c = g.getContext('2d', { willReadFrequently: true }); c.imageSmoothingEnabled = false;
  c.drawImage(display, 0, 0, g.width, g.height);
  const d = c.getImageData(0, 0, g.width, g.height).data;
  let sum = 0, edges = 0;
  for (let i = 0; i < d.length; i += 4) { sum += d[i] + d[i + 1] + d[i + 2]; if (i >= 4 && Math.abs(d[i] - d[i - 4]) > 24) edges++; }
  return { sum, edges };
});

// Deslizamientos para tener a la vista los dos mandos de ESCUCHA al abrir la hoja de la cámara puesta,
// medidos por caso (395 × 741 con DSi; 821 × 395 con FILM en cada piel).
// (al abrir, con la hoja en 395 × 741 solo SIGUE EL SONIDO está entera; en 821 × 395 con FILM, ninguna:
//  la tira pone antes las variantes y el diseño obliga a deslizar)
const TOPE_DESLIZAR = { 'DSI interfaz': 0, 'FILM interfaz': 1, 'FILM objeto': 1 };
const deslizamientos = {}, enterosAlAbrir = {};
// Una tecla entera: dentro de la pantalla y de su tira, sin texto cortado y alcanzable en sus cuatro esquinas.
const entera = button => {
  const r = button.getBoundingClientRect();
  const clip = button.closest('[data-cam-tira]')?.getBoundingClientRect() || { left: 0, right: innerWidth };
  return r.height >= 44 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight
    && r.left >= clip.left - 1 && r.right <= clip.right + 1
    && button.scrollWidth <= button.clientWidth + 1
    && [r.left + 5, r.right - 5].every(x => [r.top + 5, r.bottom - 5].every(y => button.contains(document.elementFromPoint(x, y))));
};

// Abre la hoja de la cámara puesta y toca un mando de ESCUCHA, como una persona: los deslizamientos
// que haga falta para alcanzarlo desde como abre la hoja se cuentan contra el tope medido.
async function abrirEscucha(page, piel, mando) {
  const caso = (await page.evaluate(() => camFamily)) + ' ' + piel;
  deslizamientos[caso] = 0;
  const onSwipe = () => deslizamientos[caso]++;
  await abreVariantes(page, async sel => (await aLaVista(page, sel, { onSwipe })).tap());
  const selector = '#navPicker[open][data-current="true"] .si-escucha';
  const chips = await page.locator(selector + ' .si-chip').all();
  // Al abrir, sin traer nada a la vista.
  const row = await page.locator(selector).evaluate(fila => ({
    teclas: [...fila.querySelectorAll('.si-chip')].map(b => b.innerText.trim()),
    frase: !!document.querySelector('.si-escucha-dice'),
    rotulo: !!fila.querySelector(':scope > small'),
  }));
  const alAbrir = enterosAlAbrir[caso] = [];
  for (const chip of chips) alAbrir.push(await chip.evaluate(entera));
  const teclas = ['sigue el sonido', 'dispara al golpe'];
  assert.deepEqual(row, { teclas: piel === 'interfaz' ? teclas : teclas.map(t => t.toUpperCase()), frase: false, rotulo: false },
    piel + ' · los dos mandos de ESCUCHA, sin rótulo ni frase, al abrir la cámara puesta');
  // Cada mando, entero y alcanzable cuando está en su sitio de la tira. Es un barrido de medida:
  // al acabar, la tira vuelve a como abrió.
  const abrio = await chips[0].evaluate(b => b.closest('[data-cam-tira]').scrollLeft);
  for (const [i, chip] of chips.entries()) {
    await aLaVista(page, chip);
    assert.ok(await chip.evaluate(entera), piel + ' · ESCUCHA · ' + row.teclas[i] + ' entera y alcanzable');
  }
  await chips[0].evaluate((b, left) => { b.closest('[data-cam-tira]').scrollLeft = left; }, abrio);
  await tocaEscucha(page, caso, mando);
  assert.ok(deslizamientos[caso] <= TOPE_DESLIZAR[caso], caso + ' · ESCUCHA a dos toques: ' + JSON.stringify({ alAbrir, deslizamientos: deslizamientos[caso] }));
}
const tocaEscucha = async (page, caso, mando) => (await aLaVista(page, mando, { onSwipe: () => deslizamientos[caso]++ })).tap();

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    await page.waitForTimeout(900);
    await page.evaluate(() => { _setCamFamily('DSI'); document.getElementById('dsiTrama').value = 0; document.getElementById('dsiTrama').dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('dsiCelda').value = 1; document.getElementById('dsiCelda').dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForTimeout(500);

    // ── Apagada: nada cambia ──
    const off = await page.evaluate(() => flipEscucha.state());
    assert.deepEqual([off.on, off.applied, document => 0].slice(0, 2), [false, null]);
    const quiet = await print(page);

    // ── Encendida: el bajo agranda la trama mientras pinta, y el mando vuelve ──
    await page.evaluate(() => { flipEscucha.inject({ bass: 1 }); return flipEscucha.set(true); });
    await page.waitForTimeout(600);
    const loud = await page.evaluate(() => ({ ...flipEscucha.state(), celda: dsiCeldaVal, perilla: document.getElementById('dsiCelda').value, guardado: JSON.parse(localStorage.getItem('flipSettings') || '{}').dsiCeldaVal, body: document.body.dataset.escucha }));
    assert.equal(loud.on, true);
    assert.equal(loud.body, 'si');
    assert.deepEqual(loud.applied, [4], 'con el bajo a tope la celda se pinta a 4');
    assert.equal(loud.celda, 1, 'y el mando vuelve a su valor al acabar el cuadro');
    assert.equal(String(loud.perilla), '1', 'la perilla de AJUSTES no se mueve');
    assert.ok(loud.guardado == null || loud.guardado === 1, 'no se guarda movido: ' + loud.guardado);
    const moved = await print(page);
    assert.ok(Math.abs(moved.edges - quiet.edges) > quiet.edges * 0.12, 'el visor cambia con el bajo: ' + JSON.stringify({ quiet, moved }));
    await page.evaluate(() => flipEscucha.inject({ bass: 0 }));
    await page.waitForTimeout(500);
    const back = await print(page);
    assert.ok(Math.abs(back.edges - quiet.edges) < quiet.edges * 0.08, 'sin bajo vuelve a verse como antes: ' + JSON.stringify({ quiet, back }));
    assert.deepEqual((await page.evaluate(() => flipEscucha.state())).applied, [1]);
    step('el bajo mueve la trama mientras pinta y el mando vuelve', { bordes: [quiet.edges, moved.edges, back.edges] });

    // ── La foto sale con la modulación ──
    await page.evaluate(() => flipEscucha.inject({ bass: 1 }));
    const before = (await page.evaluate(() => flipEscucha.state())).paths.capture || 0;
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => document.getElementById('deckGallery').classList.contains('has-shot'), null, { timeout: 8000 });
    const paths = (await page.evaluate(() => flipEscucha.state())).paths;
    assert.ok((paths.capture || 0) > before, 'la foto pasa por la escucha: ' + JSON.stringify(paths));
    assert.equal(await page.evaluate(() => dsiCeldaVal), 1);
    step('la foto se toma con el mando movido', { caminos: Object.keys(paths) });

    // ── Una cámara sin mando que mover ──
    await page.evaluate(() => { flipEscucha.inject({ bass: 1, mid: 1, high: 1 }); _setCamFamily('AUTO03'); });
    await page.waitForTimeout(500);
    const plain = await page.evaluate(() => flipEscucha.state());
    assert.deepEqual([plain.mueve, plain.applied], [false, null], 'AUTO 03 no tiene mando que mover');
    await page.evaluate(() => _setCamFamily('DLPHN'));
    await page.waitForTimeout(500);
    const dlp = await page.evaluate(() => ({ ...flipEscucha.state(), contraste: dlpContrastVal, resplandor: dlpResonanceVal }));
    assert.equal(dlp.applied.length, 2, 'DLPHN mueve dos mandos');
    assert.ok(dlp.applied[0] > dlp.contraste && dlp.applied[1] > dlp.resplandor, 'los dos suben mientras pinta: ' + JSON.stringify(dlp));
    step('cada cámara mueve lo suyo; la que no tiene mando no se rompe', { DLPHN: dlp.applied, base: [dlp.contraste, dlp.resplandor] });

    // ── AL GOLPE: el disparador espera el pulso ──
    await page.evaluate(() => { _setCamFamily('DSI'); flipEscucha.inject({ bass: 0 }); flipEscucha.golpe(true); window.__shots = 0; const real = window._downloadBlob; window._downloadBlob = function () { window.__shots++; return real.apply(this, arguments); }; });
    await page.waitForTimeout(300);
    await page.locator('#deckShutter').click();
    await page.locator('#deckShutter').click();           // un segundo toque mientras espera no suma otra foto
    await page.waitForTimeout(500);
    const waiting = await page.evaluate(() => ({ ...flipEscucha.state(), shots: window.__shots, espera: document.getElementById('deckShutter').classList.contains('espera'), ojo: +getComputedStyle(document.querySelector('#deckShutter .silueta .ojo')).opacity }));
    assert.deepEqual([waiting.armed, waiting.shots, waiting.espera, waiting.ojo], [true, 0, true, 0], 'espera con el ojo cerrado, sin foto todavía');
    await page.evaluate(() => flipEscucha.inject({ bass: 1, beat: 1 }));
    await page.waitForFunction(() => window.__shots === 1, null, { timeout: 4000 });
    await page.waitForTimeout(700);
    const fired = await page.evaluate(() => ({ ...flipEscucha.state(), shots: window.__shots, espera: document.getElementById('deckShutter').classList.contains('espera') }));
    assert.deepEqual([fired.armed, fired.shots, fired.espera], [false, 1, false], 'una sola foto, en el golpe');
    await page.evaluate(() => flipEscucha.inject({ bass: 0 }));
    const t0 = Date.now();
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => window.__shots === 2, null, { timeout: 6000 });
    const waited = Date.now() - t0;
    assert.ok(waited > 2000 && waited < 4500, 'sin golpe, sale sola a los 2,5 s: ' + waited + ' ms');
    await page.evaluate(() => flipEscucha.golpe(false));
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => window.__shots === 3, null, { timeout: 3000 });
    step('AL GOLPE: espera el pulso con el ojo cerrado; una foto por toque', { sinGolpe: waited + ' ms' });

    // ── Con el micrófono de verdad ──
    await page.evaluate(() => { flipEscucha.inject(null); return flipEscucha.set(false); });
    assert.equal(await page.evaluate(() => document.body.dataset.escucha), 'no');
    await abrirEscucha(page, 'interfaz', '#escuchaOn');
    await page.waitForFunction(() => flipEscucha.on && flipEscucha.state().mic, null, { timeout: 12000 });
    await page.waitForTimeout(3500);
    const real = await page.evaluate(() => ({ ...flipEscucha.state(), oye: document.getElementById('shellMic').dataset.oye, dice: document.getElementById('shellMic').getAttribute('aria-label'), chip: document.getElementById('escuchaOn').classList.contains('is-on'), descansa: document.body.classList.contains('is-resting') }));
    assert.ok(real.mic && real.chip, 'la escucha abrió el micrófono');
    assert.ok(real.oye === 'escucha' && /escuchando/.test(real.dice), 'la ficha del micrófono en Audio comunica que está escuchando: ' + JSON.stringify({ oye: real.oye, dice: real.dice }));
    assert.ok(Math.max(real.peak.bass, real.peak.mid, real.peak.high) > 0.2, 'el oído mide el pitido del micrófono de prueba: ' + JSON.stringify(real.peak));
    await page.locator('#escuchaOn').click();
    await page.waitForFunction(() => !flipEscucha.on && !flipEscucha.state().mic, null, { timeout: 6000 });
    step('con micrófono real el oído mide; se enciende y se apaga desde la cámara puesta', { picos: Object.fromEntries(Object.entries(real.peak).map(([k, v]) => [k, +v.toFixed(2)])) });
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 821, height: 395 });
    await page.evaluate(() => _setCamFamily('FILM', 'BNNOCHE3200'));
    for (const piel of ['interfaz', 'objeto']) {
      await page.evaluate(piel => flipPiel.set(piel), piel);
      await abrirEscucha(page, piel, '#escuchaGolpe');
      assert.equal(await page.locator('#escuchaGolpe').getAttribute('aria-pressed'), 'true');
      await tocaEscucha(page, 'FILM ' + piel, '#escuchaGolpe');
      assert.equal(await page.locator('#escuchaGolpe').getAttribute('aria-pressed'), 'false');
      assert.ok(deslizamientos['FILM ' + piel] <= TOPE_DESLIZAR['FILM ' + piel], 'FILM ' + piel + ' · ' + JSON.stringify(deslizamientos));
      await page.keyboard.press('Escape');
    }
    assert.deepEqual(errors, [], 'sin errores');
    step('FILM en horizontal: ESCUCHA queda a dos toques en ambas pieles', { deslizamientos, enterosAlAbrir });
    console.log('LISTEN PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
