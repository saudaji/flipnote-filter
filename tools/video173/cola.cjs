// ¿Llega al archivo el final de la toma? Tomas cortas seguidas: cuadros que pintó el bucle contra cuadros del archivo.
//   FLIP_URL=… node tools/video173/cola.cjs [tomas] [segundos] [familias]
'use strict';
const os = require('node:os');
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
const N = +(process.argv[2] || 4), S = +(process.argv[3] || 3), FAMS = (process.argv[4] || 'CLON,FILM').split(',');
(async () => {
  const browser = await launch();
  try {
    const { page } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30, obedece: { w: 1920, h: 1080 } } });
    if (process.env.PRUEBA) await page.evaluate(process.env.PRUEBA);
    for (const fam of FAMS) {
      await page.evaluate(f => { _setCamFamily(f); _applyCamState(); flipAudioSettings.aspectRatio = '9:16'; applyCamAspect(9, 16); flipAudioSettings.resolution = 'high'; flipAudioSettings.audioMode = 'on'; saveFlipAudioSettings(); }, fam);
      await page.waitForFunction(f => camFamily === f && !_flipPendingCamera(f), fam, { timeout: 20000 });
      if (await page.evaluate(() => camMode !== 'video')) await page.locator('#deckModeSwitch').click();
      const l = [];
      for (let k = 0; k < N; k++) {
        await page.waitForFunction(() => camMode === 'video' && !_flipRecBusy(), null, { timeout: 15000 });
        await page.waitForTimeout(500);
        await page.locator('#deckShutter').click();
        await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 20000 });
        await page.waitForTimeout(S * 1000);
        const t0 = Date.now();
        await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('#deckShutter').click()]);
        await page.waitForFunction(() => !recorder && window.flipUltimaToma?.archivo, null, { timeout: 15000 });
        const u = await page.evaluate(() => ({ c: flipUltimaToma.cuadros, p: flipUltimaToma.previos || 0, a: flipUltimaToma.archivo.cadencia }));
        l.push({ pintados: u.c, archivo: u.a && u.a.frames, previos: u.p, falta: u.a && u.c - u.p - u.a.frames, cierreMs: Date.now() - t0 });
      }
      console.log(fam, 'carga', os.loadavg()[0].toFixed(0), l.map(x => `${x.pintados}→${x.archivo} (previos ${x.previos}, falta ${x.falta}, ${x.cierreMs} ms)`).join('  '));
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
