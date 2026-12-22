// Lo que tarda la llamada que dibuja un cuadro del visor, en el hilo principal. Se da el percentil 10: los cuadros que
// la carga ajena no interrumpió. La columna «med» es la mediana, para ver cuánto estorbó.
// Bloques intercalados y en orden alterno.   node tools/motor/hilo.cjs URL_A URL_B FAM/VAR[,FAM/VAR…] [--bloques 6] [--cuadros 60]
'use strict';
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : +process.argv[i + 1]; };
const urls = process.argv.slice(2, 4), cams = process.argv[4].split(',').map(c => c.split('/')), B = arg('--bloques', 6), N = arg('--cuadros', 60);
(async () => {
  const browser = await launch(), P = [];
  try {
    for (const url of urls) {
      const { page } = await openFlip(browser, { url, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } }); await page.evaluate(async () => { await _flipAllLoaded(); cameraRunning = false; });
      P.push({ page });
    }
    const corre = (p, f, v, n) => p.page.evaluate(async ([f, v, n]) => { if (camFamily !== f || camVariant !== v) { _setCamFamily(f); camVariant = v; _applyCamState(); } cameraRunning = false; const out = [];
      for (let i = 0; i < n; i++) { const c = liveCamFrame(), t = performance.now(); _renderCamEngineFrame(c.source, c.srcW, c.srcH, ctxD, camMirror(), { path: 'preview', now: performance.now(), own: true }); out.push(performance.now() - t); await new Promise(r => setTimeout(r, 12)); } return out; }, [f, v, n]);
    for (const [f, v] of cams) {
      const r = [[], []]; for (const p of P) await corre(p, f, v, 40);
      for (let b = 0; b < B; b++) for (const i of b % 2 ? [1, 0] : [0, 1]) r[i].push(await corre(P[i], f, v, N));
      // «pesados»: percentil 10 de la mitad más lenta. En cámaras que reutilizan su cuadro, ahí están los que sí dibujan.
      const pesa = l => [...l].sort((a, b) => a - b).slice(l.length >> 1);
      const q = (l, k) => { const o = [...l].sort((a, b) => a - b); return o[Math.floor((o.length - 1) * k)]; };
      console.log((f + '/' + v).padEnd(16) + r.map((l, i) => { const p = l.map(b => q(b, .1)); return `${'AB'[i]} p10 ${q(l.flat(), .1).toFixed(2)} ms (bloques ${Math.min(...p).toFixed(2)}–${Math.max(...p).toFixed(2)}) med ${q(l.flat(), .5).toFixed(2)} pesados ${q(pesa(l.flat()), .1).toFixed(2)}`; }).join('   '));
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
