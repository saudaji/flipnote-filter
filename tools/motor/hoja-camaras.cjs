'use strict';
// Todas las cámaras digitales (todo menos FILM y CLON) sobre la misma foto: hoja de contacto y, con dos versiones,
// comparación punto por punto del visor y de la foto con reloj y azar fijos.
//   node tools/motor/hoja-camaras.cjs SALIDA.jpg FOTO.jpg URL_A [URL_B] [--solo VFD,OSCAM] [--cuadros 6]
const fs = require('node:fs');
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const [, , salida, foto] = process.argv, urls = process.argv.filter(a => /^https?:/.test(a)), solo = arg('--solo', '').split(',').filter(Boolean), cuadros = +arg('--cuadros', 6);
async function serie(browser, url) {
  const { page, context } = await openFlip(browser, { url, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 5 }, context: { serviceWorkers: 'block' },
    // (el azar que se sortea al cargar un motor —la semilla de TESELA o de las estampillas—: una serie fija por archivo)
    setupContext: c => c.addInitScript(() => { const G = {}; Math.random = () => { const m = /\/([\w-]+\.js)/.exec((new Error().stack || '').split('\n').slice(2).join('\n')), k = m ? m[1] : '-';
      return (G[k] = (Math.imul(G[k] ?? 9, 1664525) + 1013904223) >>> 0) / 4294967296; }; }) });
  await page.evaluate(async src => { await _flipAllLoaded(); cameraRunning = false; const im = new Image(); im.src = src; await im.decode();
    const e = 1280 / Math.max(im.width, im.height), c = window.__f = document.createElement('canvas'); c.width = Math.round(im.width * e / 2) * 2; c.height = Math.round(im.height * e / 2) * 2; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    window.__real = performance.now.bind(performance); window.__azar = Math.random; }, 'data:image/jpeg;base64,' + fs.readFileSync(foto).toString('base64'));
  const lista = await page.evaluate(solo => Object.entries(CAM_FAMILIES).flatMap(([f, c]) => c.variants.map(v => [f, v.id, v.label])).filter(([f, v]) => !['FILM', 'CLON', 'SLHT', 'ESCANER'].includes(f) && v !== 'MIA' && (!solo.length || solo.includes(f))), solo);
  const out = [];
  for (const [f, v, l] of lista) out.push(await page.evaluate(async ([f, v, l, cuadros]) => {
    _setCamFamily(f); camVariant = v; _applyCamState(); cameraRunning = false; _resetCamEngineState('capture'); _resetCamEngineState('preview');
    const hoja = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, V = hoja(display.width, display.height), F = hoja(1080, Math.round(1080 * display.height / display.width));
    const pinta = (c, o) => _renderCamEngineFrame(__f, __f.width, __f.height, c.getContext('2d', { willReadFrequently: true }), false, o);
    // (reloj de la página, hora de pared y azar fijos desde el primer cuadro: hay cámaras que siembran su estado al nacer)
    const D = Date, dia = +new D(2026, 0, 5, 12, 0, 0); let T = 5e6 - 1000, s = 9; const siembra = () => { s = 9; };
    window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(dia); } static now() { return dia; } };
    _camEngineCore.sessionSeed = 7;                              // (la de las estampillas: sale de la hora al abrir)
    Math.random = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; performance.now = () => T;
    pinta(V, { path: 'preview', now: T, own: true }); await new Promise(r => setTimeout(r, 400)); T = 5e6; siembra();          // (calienta: programas, tablas y texturas)
    try {
      for (let i = 0; i < cuadros; i++) { T += 100 / 3; pinta(V, { path: 'preview', now: T, own: true }); }
      pinta(F, { path: 'capture', now: T, resolution: 'high', outW: F.width, outH: F.height, motion: false, own: true, foto: { soltar: null } });
    } finally { performance.now = __real; Math.random = __azar; window.Date = D; }
    const r = c => c.toDataURL('image/png');
    return { k: f + ' · ' + l, v: r(V), f: r(F) };
  }, [f, v, l, cuadros]));
  await context.close();
  return out;
}
(async () => {
  const browser = await launch();
  try {
    const A = []; for (const u of urls) A.push(await serie(browser, u));
    const page = await browser.newPage();
    const n = A[0].length, cols = Math.ceil(Math.sqrt(n * 1.6)), W = 230, ima = 'const lee=async s=>{const i=new Image();i.src=s;await i.decode();const c=document.createElement("canvas");c.width=i.width;c.height=i.height;const x=c.getContext("2d",{willReadFrequently:true});x.drawImage(i,0,0);return c};';
    await page.evaluate(([n, cols, W, ima]) => { window.lee = new Function(ima + 'return lee')(); const c = window.H = document.createElement('canvas'); c.width = cols * W; c.height = Math.ceil(n / cols) * (Math.round(W * 4 / 3) + 16); const x = c.getContext('2d'); x.fillStyle = '#222'; x.fillRect(0, 0, c.width, c.height); x.font = '11px sans-serif'; }, [n, cols, W, ima]);
    let cambian = 0;
    for (let i = 0; i < n; i++) {
      const d = await page.evaluate(async ([ts, i, cols, W]) => {
        const res = []; for (const q of ['v', 'f']) { const cs = []; for (const t of ts) cs.push(await lee(t[q]));
          if (q === 'v') { const c = cs.at(-1), x = H.getContext('2d'), X = i % cols * W, Y = Math.floor(i / cols) * (Math.round(W * 4 / 3) + 16), h = Math.min(Math.round(W * 4 / 3), Math.round(W * c.height / c.width)); x.imageSmoothingQuality = 'high'; x.drawImage(c, X, Y + 16, W - 2, h); x.fillStyle = '#fff'; x.fillText(ts[0].k, X + 2, Y + 12); }
          if (cs[1]) { const [a, b] = cs.map(c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data); let s = 0, m = 0; if (a.length !== b.length) m = 999; else for (let p = 0; p < a.length; p++) { const e = Math.abs(a[p] - b[p]); if (e) s++; if (e > m) m = e; } res.push(m ? (100 * s / a.length).toFixed(2) + '% máx ' + m : 'idéntica'); } }
        return res; }, [A.map(s => s[i]), i, cols, W]);
      if (d.length) { if (d.some(x => x !== 'idéntica')) cambian++; console.log(A[0][i].k.padEnd(28) + 'visor ' + d[0].padEnd(20) + 'foto ' + d[1]); }
    }
    if (urls.length > 1) console.log(cambian ? cambian + ' cámaras CAMBIAN' : 'TODAS IDÉNTICAS (' + n + ' cámaras, visor y foto)');
    fs.writeFileSync(salida, Buffer.from((await page.evaluate(() => H.toDataURL('image/jpeg', .88))).split(',')[1], 'base64')); console.log(salida, (fs.statSync(salida).size / 1024 | 0) + ' KB');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
