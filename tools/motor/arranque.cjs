'use strict';
// Arranque en frío e inicio de uso, versiones intercaladas (A B A B…) para que la carga de la máquina les pegue igual.
//   node tools/motor/arranque.cjs URL_A [URL_B] [--vueltas 5] [--perfil]
// CPU ×4. puerta = hasta la tecla de entrada; cuadro = del toque al primer cuadro; variantes/cámara = del toque a verlo.
// --perfil: además, las funciones que más hilo principal se llevan entre abrir y 4 s después del primer cuadro.
const { launch, PIXEL, cierraPrimera } = require('../../tests/lib/harness.cjs');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const urls = process.argv.slice(2).filter(a => /^https?:/.test(a)), V = +arg('--vueltas', 5), perfil = process.argv.includes('--perfil');
const med = l => [...l].sort((a, b) => a - b)[l.length >> 1];
async function una(browser, url, conPerfil) {
  const context = await browser.newContext({ ...PIXEL, serviceWorkers: 'block' });
  try {
    await context.addInitScript(() => { window.__l = []; new PerformanceObserver(x => { for (const e of x.getEntries()) __l.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); });
    const page = await context.newPage(), cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    if (conPerfil) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
    // (tiempo de procesador del hilo principal: no lo mueve lo que haga el resto de la máquina)
    const hilo = async () => { const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value])); return m.TaskDuration * 1000; };
    const t0 = Date.now(); await page.goto(url, { waitUntil: 'load' }); await page.locator('#btnSplashOriginal').waitFor({ state: 'visible' });
    const r = { puerta: Date.now() - t0, largasPuerta: await page.evaluate(() => __l.reduce((s, x) => s + x[1], 0)), hiloPuerta: await hilo() };
    await page.evaluate(() => { window.__f = 0; const o = _renderCamEngineFrame; _renderCamEngineFrame = function () { const v = o.apply(this, arguments); if (!window.__f) window.__f = performance.now(); return v; }; });
    const toque = await page.evaluate(() => performance.now());
    await page.locator('#btnSplashOriginal').tap(); await page.waitForFunction(() => window.__f > 0);
    r.cuadro = await page.evaluate(t => __f - t, toque);
    await page.waitForTimeout(1500); await cierraPrimera(page);
    const tap = async (sel, ok) => { const t = await page.evaluate(() => performance.now()); await page.locator(sel).first().tap(); await page.waitForFunction(ok); return page.evaluate(t => new Promise(d => requestAnimationFrame(() => requestAnimationFrame(n => d(n - t)))), t); };
    r.variantes = await tap('#navRail [data-nav-open="variants"]', () => !!document.querySelector('#navPicker[open]'));
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    await page.locator('#navCameraToggle[aria-expanded="false"]').tap();
    r.camara = await tap('#navStrip [data-strip-family="OSCAM"]', () => camFamily === 'OSCAM');
    await page.waitForTimeout(600);
    r.hiloTotal = await hilo();
    r.largasUso = await page.evaluate(t => __l.filter(x => x[0] > t).reduce((s, x) => s + x[1], 0), toque);
    r.peorUso = await page.evaluate(t => Math.max(0, ...__l.filter(x => x[0] > t).map(x => x[1])), toque);
    if (conPerfil) r.perfil = (await cdp.send('Profiler.stop')).profile;
    return r;
  } finally { await context.close(); }
}
(async () => {
  const browser = await launch();
  try {
    const all = urls.map(() => []);
    for (let v = 0; v < V; v++) for (let i = 0; i < urls.length; i++) all[i].push(await una(browser, urls[i], false));
    for (let i = 0; i < urls.length; i++) console.log('AB'[i], urls[i], Object.fromEntries(Object.keys(all[i][0]).map(k => [k, Math.round(med(all[i].map(r => r[k]))) + ' (' + Math.round(Math.min(...all[i].map(r => r[k]))) + '–' + Math.round(Math.max(...all[i].map(r => r[k]))) + ')'])));
    if (perfil) {
      const p = (await una(browser, urls[0], true)).perfil, dt = p.timeDeltas, self = new Map(), incl = new Map(), by = new Map(p.nodes.map(n => [n.id, n])), padre = new Map();
      for (const n of p.nodes) for (const c of n.children || []) padre.set(c, n.id);
      const nombre = n => (n.callFrame.functionName || '(anónima)') + ' ' + n.callFrame.url.split('/').pop() + ':' + (n.callFrame.lineNumber + 1);
      p.samples.forEach((id, i) => { const ms = dt[i] / 1000, vistos = new Set(); self.set(nombre(by.get(id)), (self.get(nombre(by.get(id))) || 0) + ms); for (let q = id; q; q = padre.get(q)) { const k = nombre(by.get(q)); if (!vistos.has(k)) { vistos.add(k); incl.set(k, (incl.get(k) || 0) + ms); } } });
      for (const [t, m] of [['PROPIO', self], ['CON LO QUE LLAMA', incl]]) { console.log(t); for (const [k, v] of [...m].sort((a, b) => b[1] - a[1]).slice(0, 45)) console.log(v.toFixed(0).padStart(7), 'ms', k); }
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
