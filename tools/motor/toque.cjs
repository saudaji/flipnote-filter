// En qué se va el hilo principal al tocar VARIANTES y luego OSCAM (CPU ×4), sobre el flujo de tests/rendimiento.cjs.
//   node tools/motor/toque.cjs URL
'use strict';
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
(async () => {
  const browser = await launch();
  try {
    const { page, context } = await openFlip(browser, { url: process.argv[2], sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await page.waitForTimeout(6000);
    await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 300 });
    const toca = async (nombre, sel, listo) => {
      await cdp.send('Profiler.start');
      const ms = await page.evaluate(async ([sel, listo]) => { const ok = new Function('return ' + listo), t = performance.now(); document.querySelector(sel).click(); while (!ok()) await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return performance.now() - t; }, [sel, listo]);
      const p = (await cdp.send('Profiler.stop')).profile, by = new Map(p.nodes.map(n => [n.id, n])), dad = new Map(), self = new Map(), incl = new Map();
      for (const n of p.nodes) for (const c of n.children || []) dad.set(c, n.id);
      const k = n => { const f = n.callFrame; return (f.functionName || '(anónima)') + ' ' + f.url.split('/').pop() + ':' + (f.lineNumber + 1); };
      p.samples.forEach((id, i) => { const d = p.timeDeltas[i] / 1000, seen = new Set(); self.set(k(by.get(id)), (self.get(k(by.get(id))) || 0) + d); for (let q = id; q; q = dad.get(q)) { const x = k(by.get(q)); if (!seen.has(x)) { seen.add(x); incl.set(x, (incl.get(x) || 0) + d); } } });
      const top = m => [...m].sort((a, b) => b[1] - a[1]).slice(0, 22).map(([n, v]) => `  ${v.toFixed(0).padStart(4)}  ${n}`).join('\n');
      console.log(`\n${nombre} · ${ms.toFixed(0)} ms\n propio\n${top(self)}\n con lo que llama\n${top(incl)}`); await page.waitForTimeout(1200);
    };
    await toca('VARIANTES', '#navRail [data-nav-open="variants"]', "!!document.querySelector('#navPicker[open]')");
    await page.keyboard.press('Escape'); await page.waitForTimeout(800);
    await page.evaluate(() => document.querySelector('#navCameraToggle[aria-expanded="false"]')?.click()); await page.waitForTimeout(600);
    await toca('OSCAM', '#navStrip [data-strip-family="OSCAM"]', "camFamily === 'OSCAM'");
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
