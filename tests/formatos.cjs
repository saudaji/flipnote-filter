'use strict';
const assert = require('node:assert/strict');
const {launch, openFlip, cierraPrimera} = require('./lib/harness.cjs');

const pantallas = [[360,640],[360,800],[393,852],[395,741],[412,915],[430,932]];
const formatos = ['9:16','4:5','1:1','4:3','3:2','16:9'];

function medir() {
  const el = id => document.getElementById(id);
  const rect = n => n.getBoundingClientRect();
  const filas = ['deckGroups','navStrip','navRail'].map(el);
  const deck = el('camDeck'), estado = deck.dataset.visor || 'normal';
  const ficha = rect(deck.querySelector('.nav-strip-tile'));
  const imagen = rect(el('display')), cristal = rect(el('osd'));
  const disparo = rect(el('deckShutter')), altoFoto = cristal.width * OUT_H / OUT_W;
  const gap = parseFloat(getComputedStyle(deck).rowGap);
  const plegado = estado === 'plegado';
  const altoConFichaMinima = cristal.height - (plegado
    ? filas[0].offsetHeight + filas[2].offsetHeight + 3 * gap + 56
    : 56 - filas[1].offsetHeight);
  const {reserva, teclas} = flipGestos.rieles();
  const arriba = imagen.top - cristal.top - reserva.t;
  const abajo = cristal.bottom - reserva.b - imagen.bottom;
  const items = rect(deck.querySelector('.nav-strip-items'));
  const caben = [...deck.querySelectorAll('.nav-strip-tile')].map(rect)
    .filter(r => r.right > items.left && r.left < items.right);
  return {
    estado, cabe: altoConFichaMinima >= altoFoto + 44,
    ficha: [ficha.width, ficha.height], disparo: [disparo.width,disparo.height,disparo.bottom],
    imagen: [imagen.width,imagen.height], maxima: Math.min(cristal.width, (cristal.height - reserva.t - reserva.b) * OUT_W / OUT_H),
    centro: imagen.left + imagen.width/2 - innerWidth/2, aire: Math.abs(arriba - abajo),
    huecoMayor: Math.max(arriba, abajo), orden: filas.map(n => rect(n).bottom),
    blancos: teclas.every(t => Math.min(t.caja.w,t.caja.h) >= 44),
    fichasVisibles: caben.length, asomo: caben.some(r => r.right > items.right || r.left < items.left),
    selector: !el('navCameraToggle').hidden, ocultas: filas.every(n => n.inert && getComputedStyle(n).visibility === 'hidden')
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
                assert.equal(m.estado === 'plegado', !m.cabe, 'plegar solo si no cabe la ficha mínima');
                if (formato === '9:16') assert.equal(m.estado, 'plegado', '9:16 en toda la matriz');
                if (piel === 'interfaz' && formato === '4:5') {
                  if (width === 360 && height === 800) assert.equal(m.estado, 'franja');
                  if (width === 395 && height === 741) assert.equal(m.estado, 'plegado');
                }
                assert.equal(m.selector, !m.cabe);
                assert.equal(m.ocultas, !m.cabe);
                assert.deepEqual(m.disparo.slice(0,2), [88,84]);
                pie ??= m.disparo[2];
                assert.ok(Math.abs(m.disparo[2]-pie) <= 1 && height-pie < 32, 'anclaje del disparador');
                assert.ok(Math.abs(m.centro) <= 1 && m.aire <= 8, 'centrado y aire parejo');
                assert.ok(Math.abs(m.imagen[0]-m.maxima) <= 1, 'visor máximo');
                assert.ok(m.blancos, 'blancos de los rieles');
                if (m.cabe) {
                  anchoFicha ??= m.ficha[0];
                  const [w,h] = m.ficha;
                  assert.ok(w >= 96 && w <= 116 && w === anchoFicha && h >= (m.estado === 'normal' ? 86 : 56) && h <= 104, 'ficha');
                  assert.ok(w*h/(m.imagen[0]*m.imagen[1]) <= .15, 'área relativa de ficha');
                  assert.ok(m.orden[0] < m.orden[1] && m.orden[1] < m.orden[2] && m.orden[2] < pie, 'orden de los mandos');
                  assert.ok(m.fichasVisibles >= 4 && m.asomo, 'tres cámaras y asomo');
                }
                assert.ok(m.huecoMayor <= 96, 'aire máximo entre bloques');
                if (width === 395 && formato === '9:16') {
                  const selector = page.locator('#navCameraToggle');
                  await selector.tap();
                  assert.equal(await selector.getAttribute('aria-expanded'), 'true');
                  assert.ok(await page.locator('#navStrip').isVisible());
                  await selector.tap();
                  assert.equal(await selector.getAttribute('aria-expanded'), 'false');
                  assert.equal(await page.locator('#navStrip').isVisible(), false);
                }
              } catch (error) { fallos.push(sitio + ' · ' + error.message + ' · ' + JSON.stringify(m)); }
              casos++;
            }
          }
        }
        // En VIRTUAL la botonera tiene una fila propia. Variantes sigue
        // siendo alcanzable incluso cuando esa fila obliga a plegar Cámaras.
        await page.setViewportSize({width:360, height:640});
        await page.evaluate(() => { applyCamAspect(4,3); _setCamFamily('CONSOLA','PIXEL'); });
        await page.locator('#navCameraToggle[aria-expanded="false"]').tap();
        await page.locator('#navRail [data-nav-open="variants"]').tap();
        assert.ok(await page.locator('#navPicker[open] [data-nav-variant="PIXEL"]').isVisible());
        await page.locator('[data-nav-back]').tap();
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
  assert.deepEqual(fallos, []);
  console.log('PASS · formatos · '+casos+' combinaciones de pantalla, formato, piel y tema');
})().catch(e => {console.error(e);process.exitCode=1;});
