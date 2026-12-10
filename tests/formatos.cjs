'use strict';
const assert = require('node:assert/strict');
const {launch, openFlip, cierraPrimera, abreCamaras, abreVariantes, aReposo, esperaBanda } = require('./lib/harness.cjs');

const pantallas = [[360,640],[360,800],[393,852],[395,741],[412,915],[430,932]];
const formatos = ['9:16','4:5','1:1','4:3','3:2','16:9'];

function medir() {
  const rect = s => document.querySelector(s).getBoundingClientRect();
  const visor = rect('#display'), cristal = rect('#osd'), disparo = rect('#deckShutter');
  const first = rect('#cameraContext'), last = rect('#camDeck .deck-main');
  const header = document.querySelector('#shellTop'), style = getComputedStyle(header);
  const left = header.getBoundingClientRect().left + parseFloat(style.paddingLeft);
  const right = header.getBoundingClientRect().right - parseFloat(style.paddingRight);
  const { reserva, teclas } = flipGestos.rieles();
  const pick = rect('.nav-strip-items');
  const tiles = [...document.querySelectorAll('#navStrip [data-strip-family]')].map(k => k.getBoundingClientRect());
  const full = tiles.filter(r => r.width >= 44 && r.height >= 44 && r.left >= pick.left - .5 && r.right <= pick.right + .5);
  const asomo = tiles.some(r => r.left < pick.right - .5 && r.right > pick.right + .5);
  return {
    visor: [visor.x,visor.y,visor.width,visor.height], pie: disparo.bottom, shutter: [disparo.width,disparo.height],
    centro: visor.left + visor.width / 2 - innerWidth / 2,
    maxima: Math.min(cristal.width, (cristal.height - reserva.t - reserva.b) * OUT_W / OUT_H),
    separacion: [first.top - visor.bottom, last.top - first.bottom],
    reticula: [first.left-left, first.right-right, last.left-left, last.right-right],
    blancos: teclas.every(t => Math.min(t.caja.w,t.caja.h) >= 44),
    enteras: full.length, asomo, selector: !document.getElementById('navCameraToggle').hidden,
    abierta: !document.getElementById('cameraChoose').hidden,
  };
}
(async () => {
  const browser = await launch();
  let casos = 0;
  const fallos = [];
  try {
    for (const piel of ['interfaz','objeto']) {
      const {page,context,errors} = await openFlip(browser, {piel,context:{deviceScaleFactor:1,serviceWorkers:'block'}});
      try {
        await cierraPrimera(page);
        await page.evaluate(() => document.fonts.ready);
        for (const tema of ['claro','oscuro']) {
          await page.evaluate(t => flipRollo.setTheme(t), tema);
          for (const [width,height] of pantallas) {
            await page.setViewportSize({width,height});
            let pie;
            for (const formato of formatos) {
              await page.evaluate(async f => {
                // (los mandos de Ajustes se arman la primera vez que se abre el panel)
                if (!document.querySelector('.flip-settings-tile')) { _toggleFlipSettings(true); _toggleFlipSettings(false); }
                document.querySelector('.flip-settings-tile[data-aspect="' + f + '"]').click();
                for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
              }, formato);
              const m = await page.evaluate(medir);
              const sitio = [piel,tema,width+'x'+height,formato].join(' ');
              try {
                assert.ok(m.selector && !m.abierta, 'Cámaras se abre desde reposo');
                assert.ok(m.shutter.every(n => n >= 44), 'superficie de toque del disparador');
                pie ??= m.pie;
                assert.ok(Math.abs(m.pie - pie) <= 1 && height - pie < 32, 'anclaje del disparador');
                assert.ok(Math.abs(m.centro) <= 1, 'centrado del visor');
                assert.ok(Math.abs(m.visor[2] - m.maxima) <= 1, 'visor máximo');
                assert.ok(m.blancos, 'blancos de los rieles');
                assert.ok(m.reticula.every(x => Math.abs(x) <= 1), 'mismos márgenes en las dos bandas');
                assert.ok(m.separacion[0] >= 8 && m.separacion[1] >= 8 && m.separacion[1] <= 24, 'aire entre visor y bandas');
                await abreCamaras(page, 'digital', selector => page.locator(selector).first().tap());
                const opened = await page.evaluate(medir);
                assert.deepEqual(opened.visor, m.visor, 'abrir Cámaras no reduce el visor');
                assert.ok(opened.abierta && opened.enteras >= 3 && opened.asomo, 'tres cámaras de 44 px y asomo');
                if (width === 395 && formato === '9:16') assert.equal(await page.locator('#navCameraToggle').getAttribute('aria-expanded'), 'true');
                await page.locator('#navCameraToggle').tap();
                assert.equal(await page.locator('#navCameraToggle').getAttribute('aria-expanded'), 'false');
                assert.equal(await page.locator('#navStrip').isVisible(), false);
              } catch (error) { fallos.push(sitio + ' · ' + error.message + ' · ' + JSON.stringify(m)); }
              casos++;
            }
          }
        }
        // En VIRTUAL la botonera tiene una fila propia. Variantes sigue
        // siendo alcanzable incluso cuando esa fila obliga a plegar Cámaras.
        await page.setViewportSize({width:360, height:640});
        await page.evaluate(() => { applyCamAspect(4,3); _setCamFamily('CONSOLA','PIXEL'); });
        await esperaBanda(page);
        await abreVariantes(page, selector => page.locator(selector).first().tap());
        assert.ok(await page.locator('#navPicker[open] [data-nav-variant="PIXEL"]').isVisible());
        await page.locator('[data-nav-back]').tap();
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
  assert.deepEqual(fallos, []);
  console.log('PASS · formatos · '+casos+' combinaciones de pantalla, formato, piel y tema');
})().catch(e => {console.error(e);process.exitCode=1;});
