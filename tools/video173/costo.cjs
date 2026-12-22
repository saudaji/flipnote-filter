// Costo por cuadro de la toma (ms hasta que la gráfica termina, leyendo un punto): FILM y CLON con la fuente a 720 y a 1080.
//   FLIP_URL=… node tools/video173/costo.cjs
'use strict';
const path = require('node:path'), os = require('node:os');
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
(async () => {
  const browser = await launch();
  try {
    const { page } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30, freeze: 1 } });
    await page.addScriptTag({ path: path.join(__dirname, '../../tests/lib/clon-estilos.js') });
    for (const [fam, variant] of [['FILM', 'RETRATO400'], ['FILM', 'BNCLASICO400'], ['CLON', 'pelicula'], ['COMIC', ''], ['PRENSA', ''], ['CHISPA', ''], ['BRASA', '']].filter(x => !process.argv[2] || x[0].match(process.argv[2]))) {
      await page.evaluate(([fam, v]) => { if (fam === 'CLON') { const E = clonEstilos, l = flipClon.keep(flipClon.learn(E.styled(E.scenes.retrato(384), E.nuevos[v].recipe), 384, 384)); _setCamFamily('CLON'); flipClon.use(l.id); flipClon.aim(false); camVariant = l.id; } else { _setCamFamily(fam); if (v) camVariant = v; } _applyCamState(); applyCamAspect(9, 16); }, [fam, variant]);
      await page.waitForFunction(f => camFamily === f && !_flipPendingCamera(f), fam); await page.waitForTimeout(1500);
      const r = await page.evaluate(async () => {
        cameraRunning = false; await new Promise(s => setTimeout(s, 500));
        const src = [[720, 1280], [1080, 1920]].map(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; FlipScenes.draw(c.getContext('2d'), w, h, 'roomLit', 1, {}); return c; });
        const out = document.createElement('canvas'); out.width = 1080; out.height = 1920; const x = out.getContext('2d'), uno = document.createElement('canvas'); uno.width = uno.height = 1; const u = uno.getContext('2d', { willReadFrequently: false });
        const t = { 720: [], 1080: [] };
        for (let v = 0; v < 6; v++) for (const [i, k] of [[0, 720], [1, 1080]]) {   /* intercaladas: la carga de la máquina les toca por igual */
          await new Promise(s => setTimeout(s, 450));
          for (let n = 0; n < 14; n++) { const a = performance.now(); _renderCamEngineFrame(src[i], src[i].width, src[i].height, x, false, { path: 'capture', now: a, resolution: 'high', outW: 1080, outH: 1920, motion: true, own: true, cuadro: v * 14 + n }); u.drawImage(out, 500, 900, 1, 1, 0, 0, 1, 1); u.getImageData(0, 0, 1, 1); if (n > 3) t[k].push(performance.now() - a); }
        }
        cameraRunning = true; scheduleFrame(cameraLoop);
        const q = (a, p) => +a.sort((m, n) => m - n)[Math.floor(p * a.length)].toFixed(1);
        return Object.fromEntries(Object.entries(t).map(([k, a]) => [k, { p50: q(a, .5), p90: q(a, .9) }]));
      });
      console.log(fam, variant, JSON.stringify(r), 'carga', os.loadavg()[0].toFixed(0));
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
