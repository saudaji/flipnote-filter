'use strict';
// Costo real por cuadro del visor, cámara por cámara: el cuadro se pinta y se ESPERA a la gráfica (se lee un punto del
// visor), así que cuenta también lo que un cronómetro alrededor de la llamada no ve. Sirve para comparar dos versiones en
// la misma máquina, no para predecir un teléfono.
//   node tools/motor/costo.cjs URL_A [URL_B] [--solo FILM,VFD] [--cuadros 24] [--json salida.json]
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
const fs = require('node:fs');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const urls = process.argv.slice(2).filter(a => /^https?:/.test(a)), solo = arg('--solo', '').split(',').filter(Boolean), N = +arg('--cuadros', 24);
(async () => {
  const browser = await launch(), pages = [], out = {};
  try {
    for (const url of urls) {
      const o = await openFlip(browser, { url, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
      await o.page.evaluate(async () => { await _flipAllLoaded(); cameraRunning = false; });
      pages.push(o.page);
    }
    const list = await pages[0].evaluate(solo => Object.entries(CAM_FAMILIES).flatMap(([f, c]) => c.variants.map(v => [f, v.id])).filter(([f]) => f !== 'SLHT' && (!solo.length || solo.includes(f))), solo);
    const mide = (page, f, v) => page.evaluate(async ([f, v, N]) => {
      _setCamFamily(f); camVariant = v; _applyCamState(); cameraRunning = false;
      const uno = () => { const c = liveCamFrame(), t = performance.now(); _renderCamEngineFrame(c.source, c.srcW, c.srcH, ctxD, camMirror(), { path: 'preview', now: t, own: true }); const js = performance.now() - t; ctxD.getImageData(0, 0, 1, 1); return [js, performance.now() - t]; };
      for (let i = 0; i < 4; i++) { uno(); await new Promise(r => setTimeout(r, 34)); }
      const js = [], total = [];
      for (let i = 0; i < N; i++) { const [a, b] = uno(); js.push(a); total.push(b); await new Promise(r => setTimeout(r, 4)); }
      const m = l => +l.sort((a, b) => a - b)[l.length >> 1].toFixed(2);
      return { js: m(js), total: m(total), visor: [display.width, display.height] };
    }, [f, v, N]);
    console.log('cámara'.padEnd(26) + urls.map((u, i) => ('AB'[i] + ' js / total').padStart(20)).join(''));
    for (const [f, v] of list) {
      const r = []; for (const p of pages) r.push(await mide(p, f, v));
      out[f + '/' + v] = r;
      console.log((f + '/' + v).padEnd(26) + r.map(x => (x.js + ' / ' + x.total).padStart(20)).join('') + '  ' + r[0].visor.join('×'));
    }
    if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(out, null, 1));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
