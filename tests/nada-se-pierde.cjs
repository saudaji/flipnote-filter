'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, cierraPrimera, ENGINE, abreCamaras, abreVariantes, abreSeccion, esperaBanda, aReposo } = require('./lib/harness.cjs');

async function recorrer(browser, piel) {
  const {
    page: p,
    context,
    errors,
  } = await openFlip(browser, {
    piel,
    carrete: true,
    sceneCamera: { scene: 'roomLit', w: 640, h: 480, freeze: 2 },
    context: { viewport: { width: 395, height: 741 }, serviceWorkers: 'block' },
  });
  const tap = (s) =>
    p
      .locator(s + ':visible')
      .first()
      .tap();
  const expectVisible = (s) =>
    p
      .locator(s + ':visible')
      .first()
      .waitFor();
  const moduleKey = (id) => tap('#shellLauncher [data-module="' + id + '"]');
  try {
    await cierraPrimera(p);
    // El catálogo es el oráculo. Todas las transiciones se hacen tocando el DOM.
    const cameras = await p.evaluate(() =>
      Object.entries(CAM_FAMILIES).map(([family, cfg]) => ({
        family,
        group: cfg.grupo || 'digital',
        film: !!cfg.porVariante,
        variants: cfg.variants.filter((v) => !v.oculta).map((v) => v.id),
      }))
    );
    assert.equal(cameras.length, 18);
    assert.equal(
      cameras.reduce((n, c) => n + c.variants.length, 0),
      72
    );
    const visited = new Set();
    for (const c of cameras) {
      const tile = '[data-strip-family="' + c.family + '"]';
      if (!c.film) {
        await abreCamaras(p, c.group, tap);
        await tap(tile);
        await esperaBanda(p);
      }
      for (const id of c.variants) {
        if (c.film) {
          await abreCamaras(p, c.group, tap);
          await tap(tile + '[data-strip-variant="' + id + '"]');
        } else if (c.variants.length > 1) {
          await aReposo(p, tap);
          const directa = '#cameraVersions [data-version="' + id + '"]';
          if (await p.locator(directa).isVisible()) await tap(directa);
          else {
            await abreVariantes(p, tap);
            await tap('#navPicker [data-nav-variant="' + id + '"]');
          }
        }
        assert.deepEqual(await p.evaluate(() => [camFamily, camVariant]), [c.family, id]);
        visited.add(c.family + ':' + id);
      }
    }
    assert.equal(visited.size, 72);
    await abreCamaras(p, 'digital', tap);
    await tap('[data-strip-family="DSI"]');
    await abreCamaras(p, 'digital', tap);
    await tap('[data-strip-family="AUTO03"]');
    await abreCamaras(p, 'digital', tap);
    await tap('#navStrip [data-nav-previous]');
    assert.equal(await p.evaluate(() => camFamily), 'DSI');
    await tap('.ges-estrella');
    assert.equal(await p.locator('.ges-estrella').getAttribute('aria-pressed'), 'true');
    const frame = await p.locator('#gesCuadro').getAttribute('aria-label');
    await tap('#gesCuadro');
    assert.notEqual(await p.locator('#gesCuadro').getAttribute('aria-label'), frame);
    await tap('#deckModeSwitch');
    assert.equal(await p.locator('#deckModeSwitch').getAttribute('aria-checked'), 'true');
    await tap('#deckModeSwitch');
    await tap('#deckFlip');
    await tap('#deckAdjust');
    await abreSeccion(p, 'frame', tap);
    await tap('#btnCamEditClose');
    await tap('#deckShutter');
    await p.locator('#deckGallery.has-shot').waitFor();
    await tap('#deckGallery');
    await expectVisible('#viewerStage img');
    await tap('#viewerClose');
    // (estudio-uno: CAPAS, FUSIÓN y ESTAMPILLAS ya no son teclas de MODOS; ESTUDIO es su página: tests/modes.cjs)
    for (const id of ['portal', 'ascii', 'sflow', 'scrash', 'sono', 'wmp', 'stage']) {
      await tap('#shellModule');
      await moduleKey(id);
      // (el módulo puede llegar a demanda)
      await p.waitForFunction(k => flipShell.module() === k, id, { timeout: 8000 }).catch(() => {});
      assert.equal(await p.evaluate(() => flipShell.module()), id);
      await tap('#shellBack');
      assert.equal(await p.evaluate(() => flipShell.module()), 'cam');
    }
    await tap('#shellModule');
    await tap('#shellSettings');
    await expectVisible('#flipFormatTiles');
    await tap('#flipResolutionPills button:not(.active)');
    await tap('[data-feel-pref="sound"]');
    assert.equal(await p.locator('[data-feel-pref="sound"]').getAttribute('aria-pressed'), 'false');
    await tap('#flipSegAudio');
    await expectVisible('[data-audio-mode]');
    await tap('#shellMic');
    await p.locator('#flipSettingsBackdrop').tap({ position: { x: 10, y: 10 } });
    await tap('#shellModule');
    const oldTheme = await p.locator('body').getAttribute('data-tema');
    await tap('#aparienciaAbrir');
    await tap(`[data-apariencia="tema"][data-valor="${oldTheme === 'oscuro' ? 'principal' : 'oscuro'}"]`);
    assert.notEqual(await p.locator('body').getAttribute('data-tema'), oldTheme);
    const oldGrain = await p.locator('body').getAttribute('data-grano');
    await tap(`[data-apariencia="grano"][data-valor="${oldGrain === 'no' ? 'si' : 'no'}"]`);
    assert.notEqual(await p.locator('body').getAttribute('data-grano'), oldGrain);
    await tap(`[data-apariencia="piel"][data-valor="${piel === 'objeto' ? 'interfaz' : 'objeto'}"]`);
    assert.notEqual(await p.locator('body').getAttribute('data-piel'), piel);
    if ((await p.locator('body').getAttribute('data-piel')) === 'objeto') await tap('[data-apariencia="piel"][data-valor="interfaz"]');
    const palette = await p.locator('body').getAttribute('data-paleta');
    await tap(`[data-apariencia="paleta"][data-valor="${palette === 'barro' ? 'anil' : 'barro'}"]`);
    assert.notEqual(await p.locator('body').getAttribute('data-paleta'), palette);
    await p.locator('#aparienciaPanel').getByRole('button', { name: 'Cerrar' }).tap();
    await p.getByRole('button', { name: 'Plantillas', exact: true }).tap();
    await expectVisible('#primeraPanel [data-plantilla]');
    await p.locator('#primeraPanel').getByRole('button', { name: 'Cerrar' }).tap();
    await tap('#shellModule');
    await tap('.guia-entrada');
    await p.getByRole('button', { name: 'Ver el recorrido', exact: true }).tap();
    await p.getByRole('button', { name: 'Saltar', exact: true }).tap();
    if ((await p.locator('body').getAttribute('data-piel')) !== piel) {
      await tap('#shellModule');
      await tap('#aparienciaAbrir');
      await tap(`[data-apariencia="piel"][data-valor="${piel}"]`);
      await p.locator('#aparienciaPanel').getByRole('button', { name: 'Cerrar' }).tap();
      await tap('#launcherClose');
    }
    await abreCamaras(p, 'custom', tap);
    await tap('[data-strip-family="CLON"]');
    await esperaBanda(p);
    assert.equal(await p.locator('[data-clon="textura"]:visible').count(), 0, 'sin textura aplicada no se ofrece quitarla');
    await tap('.ref-tecla');
    await expectVisible('#refBuscador');
    await tap('[data-ref="cerrar"]');
    const [file] = await Promise.all([p.waitForEvent('filechooser'), tap('[data-clon="abrir"]')]);
    assert.ok(file);
    await tap('[data-clon="copiar"]');
    await tap('[data-clon="galeria"]');
    await expectVisible('.clon-carta');
    await tap('[data-clon="pasar"]');
    await expectVisible('#clonCapa');
    await tap('[data-clon="capa-cerrar"]');
    await tap('[data-clon="recibir"]');
    await expectVisible('#clonEnlace');
    await tap('[data-clon="capa-cerrar"]');
    await tap('[data-clon="borrar"]');
    await expectVisible('[data-clon="deshacer"]');
    await tap('[data-clon="deshacer"]');
    await tap('[data-clon="cerrar"]');
    await abreCamaras(p, 'custom', tap);
    await tap('[data-strip-family="ESCANER"]');
    await esperaBanda(p);
    assert.equal(await p.evaluate(() => camFamily), 'ESCANER');
    await tap('[data-tex="galeria"]');
    await expectVisible('#texGaleria');
    await tap('[data-tex="cerrar"]');
    assert.deepEqual(errors, []);
    console.log(ENGINE, piel, cameras.length + ' familias', visited.size + ' variantes y herramientas alcanzadas');
  } finally {
    await context.close();
  }
}
(async () => {
  const b = await launch();
  try {
    for (const piel of ['interfaz', 'objeto']) await recorrer(b, piel);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
