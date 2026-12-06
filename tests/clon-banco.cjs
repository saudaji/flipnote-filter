// FLIP_URL=<servidor> node tests/clon-banco.cjs [--json] [--neon] [--muestra] [--cpu4] [--fit-corregido] [--control] [--exigir-meta]
'use strict';
const path = require('node:path');
const { launch, openFlip } = require('./lib/harness.cjs');
const flags = new Set(process.argv.slice(2));
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const one = n => Math.round(n * 10) / 10;

async function measure({ id, neon, experiment, control }) {
  const item = clonBanco.lista.find(x => x.id === id);
  const { scB, refLimpia, verdadB, refFoto } = await clonBanco.preparar(item, { size: 384, foto: true });
  const scenes = [item.B, ...Object.keys(clonEstilos.scenes).filter(s => s !== item.A && s !== item.B)];
  const compare = (truth, image) => __clonFrozen.compareCanvases(truth, image, !!item.recipe.pixel);
  const row = { id, familia: item.familia, aprende: item.A, B: item.B, piso: {} };
  const targets = (neon ? scenes.slice(0, 1) : scenes).map(name => {
    const source = name === item.B ? scB : clonBanco.escena(name);
    const truth = name === item.B ? verdadB : clonBanco.render(source, item.recipe);
    row.piso[name] = compare(truth, source).nota;
    return { name, source, truth };
  });
  for (const [key, ref] of [['limpia', refLimpia], ['foto', refFoto]]) {
    const t0 = performance.now();
    const l = flipClon.learn(ref);
    const ms = performance.now() - t0;
    if (!Number.isFinite(l.score)) throw Error(id + ': fit sin nota');
    const scenes = {};
    for (const { name, source, truth } of targets) {
      const out = document.createElement('canvas');
      out.width = source.width;
      out.height = source.height;
      if (!flipClon._render(l, source, out)) throw Error(id + ': render fallido');
      scenes[name] = compare(truth, out);
    }
    const fitCorregido = experiment ? l._ensayoFit() : undefined;
    let qr, paridadPase;
    if (control) {
      const bytes = flipClon.pass.pack(l), decoded = flipClon.pass.unpack(bytes);
      paridadPase = !!decoded && String(flipClon.pass.pack(decoded)) === String(bytes);
      const saved = flipClon.keep(l);
      qr = flipClon.pass.qr(saved.id)?.version || null;
    }
    const scores = Object.values(scenes).map(s => s.nota);
    row[key] = { fit: l.score, fitCorregido, qr, paridadPase, ms, bytes: flipClon.pass.pack(l).length,
      media: scores.reduce((a, b) => a + b, 0) / scores.length, peor: Math.min(...scores),
      scenes, deteccion: { limitado: l.limited, pixel: l.pixel, trama: l.screen, grano: l.grain, borde: l.edge } };
  }
  return row;
}

(async () => {
  const start = Date.now();
  const browser = await launch();
  try {
    const experiment = flags.has('--fit-corregido'), control = flags.has('--control');
    const target = experiment ? require('./lib/clon-fit-experimento.js')(browser) : browser;
    const { page, context, errors } = await openFlip(target, { sceneCamera: { scene: 'roomLit', w: 640, h: 480, fps: 15 } });
    for (const file of ['clon-refs.js', 'clon-estilos.js', 'clon-banco.js', 'clon-medida.js'])
      await page.addScriptTag({ path: path.join(__dirname, 'lib', file) });
    const cpu = flags.has('--cpu4') ? 4 : 1;
    if (cpu > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: cpu });
    const ids = await page.evaluate(sample => {
      const seen = new Set();
      return clonBanco.lista.filter(x => !sample || (!seen.has(x.familia) && seen.add(x.familia))).map(x => x.id);
    }, flags.has('--muestra'));
    const rows = [];
    for (const id of ids) rows.push(await page.evaluate(measure, { id, neon: flags.has('--neon'), experiment, control }));
    if (errors.length) throw Error(errors.join('\n'));
    const resumen = {};
    for (const key of ['limpia', 'foto']) {
      const values = rows.map(r => r[key]);
      resumen[key] = { fit: one(mean(values.map(v => v.fit))), media: one(mean(values.map(v => v.media))),
        peor: Math.min(...values.map(v => v.peor)), ge95: values.filter(v => v.media >= 95).length,
        msMax: Math.round(Math.max(...values.map(v => v.ms))), bytesMax: Math.max(...values.map(v => v.bytes)) };
    }
    if (control && rows.some(r=>['limpia','foto'].some(k=>!r[k].paridadPase || !r[k].qr || r[k].qr>26 || r[k].bytes>=1250))) {
      console.error('Algún pase no cumple tamaño, QR o ida y vuelta.');
      process.exitCode = 1;
    }
    const cumple = mean(rows.map(r=>r.limpia.media)) >= 95 && mean(rows.map(r=>r.foto.media)) >= 90
      && rows.every(r=>Math.min(r.limpia.peor,r.foto.peor) >= 85);
    if (flags.has('--exigir-meta') && !cumple) process.exitCode = 1;
    const result = { cumple, segundos: one((Date.now() - start) / 1000), cpu, n: rows.length, resumen, rows };
    console.log(JSON.stringify(flags.has('--json') ? result : { ...result, rows: undefined }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
