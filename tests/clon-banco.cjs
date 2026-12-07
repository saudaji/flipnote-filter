// FLIP_URL=<servidor> node tests/clon-banco.cjs [--json] [--neon] [--muestra] [--cpu4] [--fit-corregido] [--control] [--exigir-meta] [--semilla=N ...]
'use strict';
const path = require('node:path');
const { launch, openFlip } = require('./lib/harness.cjs');
const flags = new Set(process.argv.slice(2));
const seedArgs=process.argv.slice(2).filter(v=>v.startsWith('--semilla='));
const seeds=seedArgs.map(arg=>{
  const value=arg.slice('--semilla='.length);
  if(!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)>0xffffffff)throw Error('Semilla inválida: '+value);
  return Number(value);
});
if(new Set(seeds).size!==seeds.length) throw Error('Semillas repetidas');
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const one = n => Math.round(n * 10) / 10;

async function measure({ id, seed, neon, experiment, control }) {
  const bank=seed==null ? clonBanco : clonSemillas.banco(seed);
  const item = bank.lista.find(x => x.id === id);
  const { scB, refLimpia, verdadB, refFoto } = await bank.preparar(item, { size: 384, foto: true });
  const scenes = bank.targets || [item.B, ...Object.keys(clonEstilos.scenes).filter(s => s !== item.A && s !== item.B)];
  const compare = (truth, image) => __clonFrozen.compareCanvases(truth, image, !!item.recipe.pixel);
  const row = { id, seed, familia: item.familia, aprende: item.A, B: item.B, piso: {} };
  row.receta = {pixel:item.recipe.pixel, trama:item.recipe.halftone, poster:item.recipe.poster,
    print:item.recipe.print, ca:item.recipe.ca};
  const targets = (neon ? scenes.slice(0, 1) : scenes).map(name => {
    const source = name === item.B ? scB : bank.escena(name);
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
      scenes, deteccion: { limitado: l.limited, pixel: l.pixel, trama: l.screen, grano: l.grain, borde: l.edge,
        tintas: l.palette, ca: l.ca, contorno: l.edgeW, absoluto: !!l.absoluteTone,
        bandas: !!l.bandPal, transferencia: l.transferV || 0, modelo: l.grade?.[0] || 0 } };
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
    if(seeds.length)await page.addScriptTag({path:path.join(__dirname,'lib','clon-semillas.js')});
    // (calibración: CLON_CAL='{"scene":0.5}' cambia los mandos de «clona el reparto» para esta corrida)
    if (process.env.CLON_CAL) await page.evaluate(c => Object.assign(flipClon._clone, c), JSON.parse(process.env.CLON_CAL));
    const rows = [];
    for(const seed of seeds.length ? seeds : [null]){
      const ids = await page.evaluate(({sample,seed}) => {
        const bank=seed==null ? clonBanco : clonSemillas.banco(seed);
        const seen = new Set();
        return bank.lista.filter(x => !sample || (!seen.has(x.familia) && seen.add(x.familia))).map(x => x.id);
      }, {sample:flags.has('--muestra'),seed});
      for (const id of ids) rows.push(await page.evaluate(measure, { id, seed, neon: flags.has('--neon'), experiment, control }));
    }
    if (errors.length) throw Error(errors.join('\n'));
    const resumen = {};
    for (const key of ['limpia', 'foto']) {
      const values = rows.map(r => r[key]);
      resumen[key] = { fit: one(mean(values.map(v => v.fit))), media: one(mean(values.map(v => v.media))),
        peor: Math.min(...values.map(v => v.peor)), ge95: values.filter(v => v.media >= 95).length,
        ge90: values.filter(v => v.media >= 90).length, bajo85:values.filter(v=>v.peor<85).length,
        escenasBajo85:values.reduce((n,v)=>n+Object.values(v.scenes).filter(s=>s.nota<85).length,0),
        msMax: Math.round(Math.max(...values.map(v => v.ms))), bytesMax: Math.max(...values.map(v => v.bytes)) };
    }
    if (control && rows.some(r=>['limpia','foto'].some(k=>!r[k].paridadPase || !r[k].qr || r[k].qr>26 || r[k].bytes>=1250))) {
      console.error('Algún pase no cumple tamaño, QR o ida y vuelta.');
      process.exitCode = 1;
    }
    const cumple = rows.length>0 && rows.every(r=>r.limpia.media>=95 && r.foto.media>=90 && Math.min(r.limpia.peor,r.foto.peor)>=85);
    if (flags.has('--exigir-meta') && !cumple) process.exitCode = 1;
    const result = { cumple, semillas:seeds, segundos: one((Date.now() - start) / 1000), cpu, n: rows.length, resumen, rows };
    console.log(JSON.stringify(flags.has('--json') ? result : { ...result, rows: undefined }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
