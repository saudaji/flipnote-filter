// BITÁCORA: lo que tiene que seguir siendo verdad.
//   · apunta cada gesto con su módulo, su clase (toque, largo, arrastre) y el nombre de lo tocado;
//   · nunca lo que se escribe; · se queda en el aparato (ninguna petición sale por ella);
//   · no pasa de 600 entradas y sobrevive a recargar la página; · se puede borrar.
//   FLIP_URL=http://127.0.0.1:8760 node tests/bitacora.cjs
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser);
    await page.waitForTimeout(500);
    await page.evaluate(() => flipBitacora.borra());
    // un toque en la tecla de módulos, y cerrar
    await page.locator('#shellModule').click();
    await page.waitForTimeout(300);
    await page.locator('#launcherClose').click();
    await page.waitForTimeout(300);
    // un arrastre y un toque largo sobre el visor
    const b = await page.evaluate(() => { const r = display.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
    await page.mouse.move(b[0] + b[2] * 0.3, b[1] + b[3] * 0.5); await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(b[0] + b[2] * (0.3 + i * 0.05), b[1] + b[3] * 0.5);
    await page.mouse.up();
    await page.mouse.move(b[0] + b[2] * 0.5, b[1] + b[3] * 0.3); await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up();
    await page.waitForTimeout(200);
    const log = await page.evaluate(() => flipBitacora.lee());
    assert.deepEqual(log.map(e => e.que), ['toque', 'toque', 'arrastre', 'largo'], 'cada gesto con su clase: ' + JSON.stringify(log.map(e => e.que)));
    assert.ok(/#shellModule/.test(log[0].sobre) && /#launcherClose/.test(log[1].sobre), 'el nombre de lo tocado: ' + log[0].sobre + ' | ' + log[1].sobre);
    assert.ok(log.every(e => e.en && e.t > 0 && e.ms >= 0 && e.xy.length === 2), 'módulo, hora, duración y sitio');
    assert.ok(log[2].a && log[2].a[0] > log[2].xy[0], 'el arrastre dice a dónde fue');
    step('apunta toques, arrastres y toques largos con su módulo y lo tocado', log.map(e => e.que + ' ' + e.sobre.slice(0, 24)));
    // lo que se escribe no se apunta
    await page.evaluate(() => {
      const i = document.createElement('input'); i.id = 'bitacoraPrueba'; i.value = 'secreto-123'; i.style.cssText = 'position:fixed;left:4px;top:4px;z-index:99999'; document.body.appendChild(i);
      i.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, clientX: 8, clientY: 8, bubbles: true }));
      i.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, clientX: 8, clientY: 8, bubbles: true }));
      i.remove();
    });
    const tras = await page.evaluate(() => flipBitacora.lee());
    assert.ok(/#bitacoraPrueba/.test(tras[tras.length - 1].sobre) && !JSON.stringify(tras).includes('secreto'), 'tocar un campo apunta el campo, no lo escrito: ' + tras[tras.length - 1].sobre);
    // el tope y la recarga (los eventos, sobre un elemento, como llegan los toques de verdad)
    await page.evaluate(() => { for (let i = 0; i < 700; i++) { document.body.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 9, clientX: 5, clientY: 5, bubbles: true })); document.body.dispatchEvent(new PointerEvent('pointerup', { pointerId: 9, clientX: 5, clientY: 5, bubbles: true })); } });
    const n = await page.evaluate(() => flipBitacora.lee().length);
    assert.equal(n, 600, 'no pasa de 600 entradas');
    await page.waitForTimeout(1800);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.flipBitacora, null, { timeout: 15000 });
    assert.ok(await page.evaluate(() => flipBitacora.lee().length) >= 600 - 5, 'sobrevive a recargar');
    assert.ok((await page.evaluate(() => flipBitacora.texto())).split('\n').length >= 590, 'y se lee renglón por renglón');
    await page.evaluate(() => flipBitacora.borra());
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('flip.bitacora')).length), 0, 'se borra');
    const fuente = require('node:fs').readFileSync(require('node:path').join(__dirname, '../docs/bitacora.js'), 'utf8');
    assert.ok(!/fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|\.src\s*=|postMessage/.test(fuente), 'nada sale del aparato: el archivo no tiene ninguna vía de red');
    assert.deepEqual(errors, [], 'sin errores');
    step('tope de 600, sobrevive a recargar, se borra, y nada sale del aparato');
    console.log('PASS bitacora');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
