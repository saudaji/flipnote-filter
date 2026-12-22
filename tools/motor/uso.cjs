// Uso largo y grabación, dos versiones a la vez en el mismo navegador (la carga de la máquina les pega igual).
//   node tools/motor/uso.cjs URL_A [URL_B] [--minutos 5]
// grabar = del toque al disparador hasta que el grabador corre (CPU ×4, 3 tomas por cámara); memoria = montón de JS tras
// pedir recolección, nodos y contextos de gráfica vivos, cada 30 s, cambiando de cámara cada 5 s.
'use strict';
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const urls = process.argv.slice(2).filter(a => /^https?:/.test(a)), min = +arg('--minutos', 5), med = l => [...l].sort((a, b) => a - b)[l.length >> 1];
(async () => {
  const browser = await launch();
  try {
    const p = [];
    for (const url of urls) {
      const { page, context } = await openFlip(browser, { url, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
      const cdp = await context.newCDPSession(page); await cdp.send('Performance.enable'); await cdp.send('HeapProfiler.enable'); p.push({ page, cdp, url });
    }
    for (const fam of ['DSI', 'FILM', 'CLON']) {
      const t = urls.map(() => []);
      for (const { page } of p) { await page.evaluate(async f => { await _flipEnsure(_flipCameraAssets[f]); _setCamFamily(f); camMode = 'video'; }, fam); await page.waitForTimeout(800); }
      for (let r = 0; r < 3; r++) for (let i = 0; i < p.length; i++) {
        const { page, cdp } = p[i]; await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        t[i].push(await page.evaluate(async () => { const t0 = performance.now(); btnCap.click(); while (!(recorder && recorder.state === 'recording')) { if (performance.now() - t0 > 15000) return NaN; await new Promise(s => setTimeout(s, 4)); } return performance.now() - t0; }));
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await page.waitForTimeout(700);
        const baja = page.waitForEvent('download', { timeout: 60000 }); await page.evaluate(() => btnCap.click()); await baja; await page.waitForTimeout(500);
      }
      console.log('grabar ' + fam.padEnd(5) + t.map((l, i) => `${'AB'[i]} ${Math.round(med(l))} ms (${Math.round(Math.min(...l))}–${Math.round(Math.max(...l))})`).join('   '));
    }
    const fams = await p[0].page.evaluate(() => { camMode = 'foto'; return Object.keys(CAM_FAMILIES).filter(f => f !== 'SLHT'); });
    for (const { page } of p) await page.evaluate(() => { camMode = 'foto'; });
    const mide = async c => { await c.send('HeapProfiler.collectGarbage'); const m = Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value])); return `${(m.JSHeapUsedSize / 1048576).toFixed(1)} MB, ${m.Nodes} nodos`; };
    const t0 = Date.now(); let k = 0, sig = 0;
    while (Date.now() - t0 < min * 60000 + 500) {
      if (Date.now() - t0 >= sig) { console.log('memoria ' + String(Math.round(sig / 1000)).padStart(4) + ' s   ' + (await Promise.all(p.map(x => mide(x.cdp)))).map((s, i) => 'AB'[i] + ' ' + s).join('   ')); sig += 30000; }
      const f = fams[k++ % fams.length]; await Promise.all(p.map(({ page }) => page.evaluate(async f => { await _flipEnsure(_flipCameraAssets[f] || []); _setCamFamily(f); }, f)));
      await new Promise(r => setTimeout(r, 5000));
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
