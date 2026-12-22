// Lo que tarda una cámara en dar su PRIMER cuadro con la gráfica en frío (sombreadores sin compilar): un navegador nuevo
// por medida, versiones intercaladas. Cuenta desde que el motor ya cargó hasta que el visor se puede leer.
//   node tools/motor/primer-cuadro.cjs URL_A [URL_B] [--solo FILM,OSCAM] [--vueltas 5]
'use strict';
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const urls = process.argv.slice(2).filter(a => /^https?:/.test(a)), solo = arg('--solo', 'FILM,OSCAM').split(','), V = +arg('--vueltas', 5);
(async () => {
  const t = {};
  for (let v = 0; v < V; v++) for (const url of v % 2 ? [...urls].reverse() : urls) {
    const browser = await launch({ args: ['--disable-gpu-shader-disk-cache', '--disable-gpu-program-cache'] });
    try {
      const { page } = await openFlip(browser, { url, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
      for (const f of solo) {
        const ms = await page.evaluate(async f => {
          cameraRunning = false; await _flipEnsure(_flipCameraAssets[f]); _setCamFamily(f); cameraRunning = false; await new Promise(r => setTimeout(r, 300));
          if (f === 'FILM') await flipFilm.ready?.(camVariant);
          const c = liveCamFrame(), t = performance.now();
          _renderCamEngineFrame(c.source, c.srcW, c.srcH, ctxD, camMirror(), { path: 'preview', now: t, own: true }); ctxD.getImageData(0, 0, 1, 1);
          return performance.now() - t;
        }, f);
        ((t[f] ||= {})[url] ||= []).push(ms);
      }
    } finally { await browser.close(); }
  }
  for (const f of solo) console.log(f.padEnd(10) + urls.map((u, i) => { const l = t[f][u].sort((a, b) => a - b); return `${'AB'[i]} ${l[l.length >> 1].toFixed(0)} ms (${l[0].toFixed(0)}–${l.at(-1).toFixed(0)})`; }).join('   '));
})().catch(e => { console.error(e); process.exitCode = 1; });
