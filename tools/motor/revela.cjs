// Revela fotos con FILM y guarda cada una en PNG, al lado largo pedido.  node tools/motor/revela.cjs CARPETA FOTO[,…] URL PELÍCULA[,…] [--lado 1792] [--ev 0]
'use strict';
const fs = require('node:fs'), path = require('node:path');
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const [, , dir, fotos, url, pelis] = process.argv;
(async () => {
  const browser = await launch();
  try {
    const { page } = await openFlip(browser, { url, sceneCamera: { scene: 'roomLit', w: 640, h: 480, fps: 5 } }); await page.evaluate(async () => { await _flipAllLoaded(); cameraRunning = false; });
    for (const f of fotos.split(',')) for (const k of pelis.split(',')) {
      const d = await page.evaluate(async ([src, k, lado, ev]) => { const im = new Image(); im.src = src; await im.decode(); await flipFilm.ready(k); const e = lado / Math.max(im.width, im.height), w = Math.round(im.width * e), h = Math.round(im.height * e), c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, h);
        const r = flipFilm.develop(c, { stock: k, format: 3, paper: 1, ev, push: 0, grain: true, seed: 7.31, live: false }); return (r.canvas || r).toDataURL('image/png').split(',')[1]; }, ['data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64'), k, +arg('--lado', 1792), +arg('--ev', 0)]);
      const o = path.join(dir, path.parse(f).name + '.' + k + '.png'); fs.writeFileSync(o, Buffer.from(d, 'base64')); console.log(o);
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
