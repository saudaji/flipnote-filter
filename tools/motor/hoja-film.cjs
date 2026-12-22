'use strict';
// Hoja de contacto de FILM: las 17 películas sobre las mismas fotos, antes y después (o una sola versión).
//   node tools/motor/hoja-film.cjs SALIDA.jpg FOTO.jpg[,FOTO2.jpg] URL_A [URL_B] [--solo CINE500T,…] [--lado 420] [--recorte] [--cal v138]
// --recorte: revela a 2048 de lado y enseña el centro punto por punto (grano, halo) en vez del cuadro entero.
// También dice, por película, cuánto cambió la imagen entre A y B (media y máximo por canal, 0–255).
const fs = require('node:fs');
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const [, , salida, fotos] = process.argv, urls = process.argv.filter(a => /^https?:/.test(a)), solo = arg('--solo', '').split(',').filter(Boolean), lado = +arg('--lado', 420), recorte = process.argv.includes('--recorte');
(async () => {
  const browser = await launch(), series = [];
  try {
    for (const url of urls) {
      const { page, context } = await openFlip(browser, { url, sceneCamera: { scene: 'roomLit', w: 640, h: 480, fps: 5 } });
      const r = await page.evaluate(async ([fotos, solo, lado, recorte, cal]) => {
        await _flipAllLoaded(); cameraRunning = false; const out = [];
        for (const src of fotos) { const im = new Image(); im.src = src; await im.decode();
          for (const k of CAM_FAMILIES.FILM.variants.map(v => v.id).filter(k => !solo.length || solo.includes(k))) {
            await flipFilm.ready(k); const e = (recorte ? 2048 : lado) / Math.max(im.width, im.height), w = Math.round(im.width * e), h = Math.round(im.height * e), f = document.createElement('canvas'); f.width = w; f.height = h; const x = f.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, h);
            const o = { stock: k, format: 3, paper: 1, ev: 0, push: 0, grain: true, seed: 7.31, live: false }; if (cal) o.calibracion = cal;
            const rev = flipFilm.develop(f, o), c = document.createElement('canvas'); c.width = recorte ? lado : w; c.height = recorte ? lado : h; const y = c.getContext('2d', { willReadFrequently: true });
            y.drawImage(rev, recorte ? -((w - lado) >> 1) : 0, recorte ? -((h - lado) >> 1) : 0);
            out.push({ k, w: c.width, h: c.height, png: c.toDataURL('image/png') });
          } }
        return out;
      }, [fotos.split(',').map(f => 'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64')), solo, lado, recorte, arg('--cal', '')]);
      series.push(r); await context.close();
    }
    const page = await browser.newPage();
    const { jpg, dif } = await page.evaluate(async series => {
      const ims = await Promise.all(series.map(s => Promise.all(s.map(async t => { const i = new Image(); i.src = t.png; await i.decode(); return i; }))));
      const n = series[0].length, V = series.length, cw = Math.max(...series[0].map(t => t.w)), ch = Math.max(...series[0].map(t => t.h)) + 16, cols = Math.max(1, Math.floor(2400 / (cw * V + 8))), filas = Math.ceil(n / cols);
      const c = document.createElement('canvas'); c.width = cols * (cw * V + 8); c.height = filas * ch; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#222'; x.fillRect(0, 0, c.width, c.height); x.font = '12px sans-serif'; const dif = [];
      for (let i = 0; i < n; i++) { const X = (i % cols) * (cw * V + 8), Y = Math.floor(i / cols) * ch, datos = [];
        for (let v = 0; v < V; v++) { x.drawImage(ims[v][i], X + v * cw, Y + 16); datos.push(x.getImageData(X + v * cw, Y + 16, series[v][i].w, series[v][i].h).data); x.fillStyle = '#fff'; x.fillText(series[v][i].k + (V > 1 ? ' · ' + (v ? 'después' : 'antes') : ''), X + v * cw + 3, Y + 12); }
        if (V > 1) { let s = 0, m = 0; for (let p = 0; p < datos[0].length; p++) { const d = Math.abs(datos[0][p] - datos[1][p]); s += d; if (d > m) m = d; } dif.push([series[0][i].k, +(s / datos[0].length * 4 / 3).toFixed(3), m]); } }
      return { jpg: c.toDataURL('image/jpeg', .9), dif };
    }, series);
    fs.writeFileSync(salida, Buffer.from(jpg.split(',')[1], 'base64'));
    for (const d of dif) console.log(d.join('\t'));
    console.log(salida, Math.round(fs.statSync(salida).size / 1024) + ' KB');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
