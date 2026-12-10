'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, cierraPrimera, abreCamaras, abreVariantes, esperaBanda } = require('./lib/harness.cjs');

const pantallas = [[360,640],[360,800],[393,852],[395,741],[412,915],[430,932]];
const formatos = ['9:16','4:5','1:1','4:3','3:2','16:9'];

// Hueco entre la imagen y las dos bandas, en px CSS (±1), por piel, pantalla y formato, en el orden de
// `formatos`: [borde inferior de la cabecera → imagen, imagen → borde superior de #cameraContext].
// Medido con la app el 10-dic sobre 5a6d543 (igual en claro y oscuro). La imagen va centrada en su
// ventana (el cristal, #osd); la ventana deja 7 px bajo la cabecera y 20,25 sobre la banda en INTERFAZ,
// y 22 y 21,5 en OBJETO, salvo en pantallas altas, donde baja para que el 9:16 se apoye en la banda.
const HUECO = {
  interfaz: {
    '360x640': [[7.38, 20.63], [13.38, 26.63], [56.38, 69.63], [99.88, 113.13], [114.88, 128.13], [132.38, 145.63]],
    '360x800': [[7.38, 20.63], [93.38, 106.63], [136.38, 149.63], [179.88, 193.13], [194.88, 208.13], [212.38, 225.63]],
    '393x852': [[7.38, 20.63], [98.88, 112.13], [145.88, 159.13], [193.38, 206.63], [209.88, 223.13], [228.88, 242.13]],
    '395x741': [[7.38, 20.63], [41.88, 55.13], [89.38, 102.63], [137.38, 150.63], [153.38, 166.63], [172.88, 186.13]],
    '412x915': [[20.47, 21.53], [124.47, 125.53], [173.97, 175.03], [223.97, 225.03], [240.97, 242.03], [261.47, 262.53]],
    '430x932': [[7.38, 20.63], [115.38, 128.63], [167.38, 180.63], [219.38, 232.63], [237.38, 250.63], [258.38, 271.63]],
  },
  objeto: {
    '360x640': [[22.25, 21.75], [32.75, 32.25], [73.25, 72.75], [114.25, 113.75], [128.25, 127.75], [144.75, 144.25]],
    '360x800': [[31.72, 22.28], [117.22, 107.78], [157.72, 148.28], [198.72, 189.28], [212.72, 203.28], [229.22, 219.78]],
    '393x852': [[28.66, 22.34], [122.16, 115.84], [166.66, 160.34], [211.66, 205.34], [226.66, 220.34], [245.16, 238.84]],
    '395x741': [[22.25, 21.75], [62.75, 62.25], [107.25, 106.75], [152.25, 151.75], [167.75, 167.25], [186.25, 185.75]],
    '412x915': [[58.27, 22.73], [156.27, 120.73], [203.27, 167.73], [250.27, 214.73], [266.77, 231.23], [285.77, 250.23]],
    '430x932': [[43.27, 22.73], [146.27, 125.73], [195.27, 174.73], [244.77, 224.23], [261.77, 241.23], [281.77, 261.23]],
  },
};
// Ancho de la ficha de cámara con Cámaras abierto (±1), por piel y ancho de pantalla; es el mismo en
// todos los formatos. Cámaras enteras a la vista: tres a 360 px, cuatro desde 393 px; más una que asoma.
const FICHA = { interfaz: { 360: 51.33, 393: 44.75, 395: 45.25, 412: 49.5, 430: 54 },
  objeto: { 360: 51.33, 393: 44.25, 395: 44.75, 412: 49, 430: 53.5 } };
const ENTERAS = { 360: 3, 393: 4, 395: 4, 412: 4, 430: 4 };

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
  // La ventana de la imagen se mide con el cristal (#osd), no con las reglas de #display.
  const ventana = [visor.top - cristal.top, cristal.bottom - visor.bottom];
  const cabecera = header.getBoundingClientRect().bottom;
  const full = tiles.filter(r => r.width >= 44 && r.height >= 44 && r.left >= pick.left - .5 && r.right <= pick.right + .5);
  const asomo = tiles.some(r => r.left < pick.right - .5 && r.right > pick.right + .5);
  return {
    visor: [visor.x,visor.y,visor.width,visor.height], pie: disparo.bottom, shutter: [disparo.width,disparo.height],
    centro: visor.left + visor.width / 2 - innerWidth / 2,
    maxima: Math.min(cristal.width, (cristal.height - reserva.t - reserva.b) * OUT_W / OUT_H),
    separacion: [first.top - visor.bottom, last.top - first.bottom], arriba: visor.top - cabecera,
    reticula: [first.left-left, first.right-right, last.left-left, last.right-right],
    blancos: teclas.every(t => Math.min(t.caja.w,t.caja.h) >= 44),
    ventana, visibles: tiles.filter(r => r.width && r.left < pick.right && r.right > pick.left).length,
    ficha: full[0] ? [full[0].width, full[0].height] : null,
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
            let pie, anchoFicha;
            for (const [f, formato] of formatos.entries()) {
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
                const anchos = piel === 'interfaz' ? { 360: 62.8, 393: 69.4, 395: 69.8, 412: 73.2, 430: 76.8 } :
                  { 360: 62.8, 393: 69, 395: 69.4, 412: 72.8, 430: 76.4 };
                assert.ok(Math.abs(m.shutter[0] - anchos[width]) <= 1 && Math.abs(m.shutter[1] - 56) <= 1,
                  'disparador · cinco posiciones, 56 px de alto: ' + m.shutter);
                pie ??= m.pie;
                assert.ok(Math.abs(m.pie - pie) <= 1 && Math.abs(height - m.pie - 8) <= 1, 'anclaje del disparador, 8 px sobre el borde: ' + (height - m.pie));
                assert.ok(Math.abs(m.centro) <= 1 && Math.abs(m.ventana[0] - m.ventana[1]) <= 1, 'centrada en su ventana: ' + JSON.stringify(m.ventana));
                const [arriba, abajo] = HUECO[piel][width + 'x' + height][f];
                assert.ok(Math.abs(m.arriba - arriba) <= 1 && Math.abs(m.separacion[0] - abajo) <= 1,
                  'hueco cabecera → imagen → banda: ' + JSON.stringify([m.arriba, m.separacion[0]]) + ' · diseño ' + JSON.stringify([arriba, abajo]));
                if (formato === '9:16') assert.ok(Math.max(m.arriba, m.separacion[0]) <= 96, 'en 9:16 la imagen llena: hueco mayor ≤ 96 px');
                assert.ok(Math.abs(m.visor[2] - m.maxima) <= 1, 'visor máximo');
                assert.ok(m.blancos, 'blancos de los rieles');
                assert.ok(m.reticula.every(x => Math.abs(x) <= 1), 'mismos márgenes en las dos bandas');
                assert.ok(Math.abs(m.separacion[1] - 12) <= 1, 'aire entre las dos bandas, 12 px: ' + m.separacion[1]);
                await abreCamaras(page, 'digital', selector => page.locator(selector).first().tap());
                const opened = await page.evaluate(medir);
                assert.deepEqual(opened.visor, m.visor, 'abrir Cámaras no reduce el visor');
                assert.ok(opened.abierta && opened.enteras === ENTERAS[width] && opened.visibles === ENTERAS[width] + 1 && opened.asomo,
                  ENTERAS[width] + ' cámaras enteras y una más visible en el degradado: ' + JSON.stringify([opened.enteras, opened.visibles]));
                const [fw, fh] = opened.ficha;
                anchoFicha ??= fw;
                assert.ok(Math.abs(fw - FICHA[piel][width]) <= 1 && fw === anchoFicha && Math.abs(fh - 44) <= 1,
                  'ficha de ' + FICHA[piel][width] + ' × 44 px, la misma en todos los formatos: ' + JSON.stringify([fw, fh, anchoFicha]));
                assert.ok(fw * fh / (m.visor[2] * m.visor[3]) <= .15, 'área de la ficha ≤ 15 % del visor');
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
