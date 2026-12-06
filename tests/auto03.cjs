// Regresión de AUTO 03 · DAY y FLASH en la gráfica (docs/auto03.js) frente al procesador:
//   FLIP_URL=http://127.0.0.1:8760 node tests/auto03.cjs [--print]
// Comprueba que:
//   · el bucle en vivo de la cámara pinta con la gráfica;
//   · la imagen de la gráfica es la del procesador, en visor, cuadro de vídeo en ALTA y foto en
//     MÁXIMA, con y sin espejo, con los mandos de EDIT y el sello: correlación, diferencia media y
//     fuerza del ruido;
//   · la foto y el vídeo salen como el visor, igual que con el procesador;
//   · el ruido no levanta el negro más que antes;
//   · sin gráfica (apagada, perdida o sin WebGL 2) pinta el procesador, y al volver la gráfica, ella;
//   · la gráfica cuesta menos por cuadro que el procesador;
//   · la fase 2 (lo que el aparato real hace) viene apagada y, encendida, hace lo que dice: DAY
//     cambia la electrónica sin cambiar la imagen, FLASH baja y entibia el fondo (con silueta, sin
//     ella y sin foco pintado si la luz del teléfono está encendida) y NIGHT aclara las hojas y
//     oscurece el cielo.
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, ENGINE } = require('./lib/harness.cjs');

// El motor de Safari amplía y elige el punto más cercano con reglas propias que no son exactas
// (a veces toma el punto de antes y a veces el de después): ahí se pide un poco menos.
const SAFARI = ENGINE === 'webkit';
const LIMIT = SAFARI ? { corr: 0.995, mad: 0.6, over3: 1.5 } : { corr: 0.9995, mad: 0.3, over3: 0.5 };

async function main() {
  const browser = await launch();
  try {
    // La carta sintética se entrega directamente a renderAuto03.
    const { page, errors } = await openFlip(browser, { todoCargado: true });
    // 1 · En vivo: el bucle de la cámara pinta DAY con la gráfica.
    await page.evaluate(() => { _setCamFamily('AUTO03'); camVariant = 'DAY'; _applyCamState(); });
    const before = await page.evaluate(() => flipAuto03.state().frames);
    // (con la máquina cargada el bucle va más lento: se espera a los cuadros, no un tiempo fijo)
    await page.waitForFunction(b => flipAuto03.state().frames - b >= 10, before, { timeout: 10000 }).catch(() => {});
    const live = await page.evaluate(() => ({ ...flipAuto03.state(), mean: FlipKit.stats(display).mean }));
    assert.ok(live.ready && live.frames - before >= 10, 'el visor en vivo pinta con la gráfica: ' + JSON.stringify(live));
    assert.ok(live.mean > 5, 'el visor en vivo no queda negro: ' + live.mean);

    const m = await page.evaluate(async ({ LIMIT }) => {
      FlipKit.hold();
      const read = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const copy = c => { const k = document.createElement('canvas'); k.width = c.width; k.height = c.height; k.getContext('2d').drawImage(c, 0, 0); return k; };
      const lumaOf = d => { const out = new Float32Array(d.length / 4); for (let i = 0, p = 0; p < out.length; i += 4, p++) out[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; return out; };
      // Un cuadro de AUTO 03: con la gráfica (gpu) o con el procesador.
      const shot = (gpu, variant, scene, path, opts = {}) => {
        flipAuto03.off = !gpu;
        FlipKit.select('AUTO03', variant);
        const src = FlipKit.paint(scene, 0.4, { w: 640, h: 360, ...(opts.paint || {}) });
        const now = opts.now || 5000, mirror = !!opts.mirror;
        if (path === 'preview') {
          _renderCamEngineFrame(src, src.width, src.height, ctxD, mirror, { path: 'preview', now });
          return copy(display);
        }
        const resolution = path === 'photo' ? 'max' : 'high';
        const dims = _getFlipRecordDimensions(display, { aspectRatio: _getCurrentAspectId(), resolution, photo: path === 'photo' });
        const canvas = document.createElement('canvas');
        canvas.width = dims.width; canvas.height = dims.height;
        _renderCamEngineFrame(src, src.width, src.height, canvas.getContext('2d'), mirror, { path: 'capture', now, resolution, outW: dims.width, outH: dims.height, motion: path === 'video' });
        return canvas;
      };
      // Diferencia entre dos imágenes del mismo tamaño.
      const diff = (a, b) => {
        const da = read(a), db = read(b), n = da.length / 4;
        let mad = 0, over3 = 0, max = 0, ma = 0, mb = 0;
        for (let i = 0; i < da.length; i += 4) {
          let worst = 0;
          for (let c = 0; c < 3; c++) { const e = Math.abs(da[i + c] - db[i + c]); mad += e; if (e > worst) worst = e; }
          if (worst > 3) over3++;
          if (worst > max) max = worst;
          ma += 0.299 * da[i] + 0.587 * da[i + 1] + 0.114 * da[i + 2]; mb += 0.299 * db[i] + 0.587 * db[i + 1] + 0.114 * db[i + 2];
        }
        return { corr: FlipKit.correlation(lumaOf(da), lumaOf(db)), mad: mad / (3 * n), over3: 100 * over3 / n, max, meanA: ma / n, meanB: mb / n };
      };
      // Fuerza del ruido: dos cuadros con semilla distinta, desviación de su diferencia.
      const noiseOf = (gpu, variant, scene, path, opts) => {
        const a = read(shot(gpu, variant, scene, path, opts)), b = read(shot(gpu, variant, scene, path, { ...opts, now: (opts && opts.now || 5000) + 33 * 7 }));
        let s = 0, q = 0; const n = a.length / 4;
        for (let i = 0; i < a.length; i += 4) { const v = 0.299 * (a[i] - b[i]) + 0.587 * (a[i + 1] - b[i + 1]) + 0.114 * (a[i + 2] - b[i + 2]); s += v; q += v * v; }
        return Math.sqrt(q / n - (s / n) ** 2);
      };
      const out = { cases: [], bad: [] };
      const check = (label, variant, scene, path, opts = {}) => {
        const cpu = shot(false, variant, scene, path, opts), gpu = shot(true, variant, scene, path, opts);
        const d = diff(cpu, gpu);
        const nc = noiseOf(false, variant, scene, path, opts), ng = noiseOf(true, variant, scene, path, opts);
        const row = { label, variant, scene, path, size: cpu.width + '×' + cpu.height, corr: +d.corr.toFixed(5), mad: +d.mad.toFixed(3), over3: +d.over3.toFixed(3), max: d.max, mean: [+d.meanA.toFixed(2), +d.meanB.toFixed(2)], noise: [+nc.toFixed(3), +ng.toFixed(3)] };
        out.cases.push(row);
        if (!(d.corr > LIMIT.corr && d.mad < LIMIT.mad && d.over3 < LIMIT.over3 && Math.abs(ng / nc - 1) < 0.1 && Math.abs(d.meanA - d.meanB) < 0.5)) out.bad.push(row);
        return { cpu, gpu };
      };

      // 2 · La misma imagen: escenas, caminos y espejo.
      for (const variant of ['DAY', 'FLASH']) {
        for (const scene of ['roomLit', 'room', 'backlight', 'text', 'portrait']) for (const path of ['preview', 'video']) check('escena', variant, scene, path);
        for (const path of ['preview', 'video', 'photo']) check('espejo', variant, 'roomLit', path, { mirror: true });
        check('foto', variant, 'cup', 'photo');
      }
      // Los mandos de EDIT y el sello.
      const keep = [auto03ToneMode, auto03SharpMode, auto03NoiseMode, auto03StampMode];
      for (const [tone, sharp, noise, stampMode] of [['SOFT', 'CRISP', 'NIGHT', 'CLASSIC'], ['PUNCH', 'LOW', 'CLEAN', 'SMALL']]) {
        [auto03ToneMode, auto03SharpMode, auto03NoiseMode, auto03StampMode] = [tone, sharp, noise, stampMode];
        for (const variant of ['DAY', 'FLASH']) for (const path of ['preview', 'video']) check(tone + '·' + sharp + '·' + noise + '·' + stampMode, variant, 'roomLit', path);
      }
      [auto03ToneMode, auto03SharpMode, auto03NoiseMode, auto03StampMode] = keep;

      // 3 · Foto y vídeo como el visor: la misma relación que con el procesador.
      const likeVisor = (gpu, variant) => {
        const visor = FlipKit.luma(shot(gpu, variant, 'roomLit', 'preview'), null, [128, 96]);
        return ['video', 'photo'].map(path => FlipKit.correlation(visor, FlipKit.luma(shot(gpu, variant, 'roomLit', path), null, [128, 96])));
      };
      out.likeVisor = {};
      for (const variant of ['DAY', 'FLASH']) out.likeVisor[variant] = { cpu: likeVisor(false, variant).map(v => +v.toFixed(4)), gpu: likeVisor(true, variant).map(v => +v.toFixed(4)) };

      // 4 · El negro: una escena negra sale igual de negra que con el procesador.
      out.black = {};
      for (const variant of ['DAY', 'FLASH']) {
        const a = FlipKit.stats(shot(false, variant, 'flat', 'video', { paint: { value: 0 } })), b = FlipKit.stats(shot(true, variant, 'flat', 'video', { paint: { value: 0 } }));
        out.black[variant] = { cpu: [+a.mean.toFixed(2), +a.p95.toFixed(2)], gpu: [+b.mean.toFixed(2), +b.p95.toFixed(2)] };
      }

      // 5 · Costo por cuadro en ALTA (vídeo), con la gráfica y con el procesador.
      const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
      const cost = (gpu, variant) => {
        flipAuto03.off = !gpu;
        FlipKit.select('AUTO03', variant);
        const src = FlipKit.paint('roomLit', 0.4, { w: 640, h: 360 });
        const dims = _getFlipRecordDimensions(display, { aspectRatio: _getCurrentAspectId(), resolution: 'high' });
        const canvas = document.createElement('canvas'); canvas.width = dims.width; canvas.height = dims.height;
        const ctx = canvas.getContext('2d'), calls = [];
        const frame = i => _renderCamEngineFrame(src, src.width, src.height, ctx, false, { path: 'capture', now: 5000 + i * 33, resolution: 'high', outW: dims.width, outH: dims.height, motion: true });
        for (let i = 0; i < 5; i++) frame(i);
        ctx.getImageData(0, 0, 1, 1);
        const t0 = performance.now();
        for (let i = 0; i < 20; i++) { const c0 = performance.now(); frame(i); calls.push(performance.now() - c0); }
        ctx.getImageData(0, 0, 1, 1);
        return { call: +median(calls).toFixed(2), total: +((performance.now() - t0) / 20).toFixed(2) };
      };
      out.cost = {};
      for (const variant of ['DAY', 'FLASH']) out.cost[variant] = { gpu: cost(true, variant), cpu: cost(false, variant) };

      // 6 · Fase 2 (lo que el aparato real hace): apagada de fábrica y, encendida, lo que promete.
      out.real = { factory: [flipAuto03.real, nightVision.real] };
      // La figura de tests/scenes.js (drawFace) en el recorte 4:3 de la escena de 640 × 360, como la
      // daría el detector (que recibe ese mismo recorte).
      const near = (uc, v) => {
        const u = (uc * 480 + 80) / 640, R = FlipScenes.ROOM, cx = R.face[0], cy = R.face[1], hh = R.faceH * 1.45, hw = hh * 0.74 * 360 / 640;
        const e = (x0, y0, rx, ry) => ((u - x0) / rx) ** 2 + ((v - y0) / ry) ** 2 < 1;
        return e(cx, cy - hh * 0.06, hw * 0.56, hh * 0.56) || (v <= cy + hh * 1.04 && e(cx, cy + hh * 1.04, hw * 1.25, hh * 0.52)) ? 1 : 0;
      };
      const maskOf = fn => () => { const w = 64, h = 48, data = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = fn((x + 0.5) / w, (y + 0.5) / h); return { data, width: w, height: h }; };
      const realShot = async (variant, scene, real, mask) => {
        flipAuto03.real = real; nightVision.real = real;
        flipSilhouette.use(mask || (() => null));
        await new Promise(r => setTimeout(r, 40));
        return shot(true, variant, scene, 'preview');
      };
      // DAY: la misma imagen con otra electrónica (color 4:1:1, realce, recorte por canal).
      const d0 = await realShot('DAY', 'roomLit', false), d1 = await realShot('DAY', 'roomLit', true);
      out.real.day = { corr: +diff(d0, d1).corr.toFixed(4), light: flipAuto03.state().light };
      // FLASH con la silueta: lo cercano conserva la luz; el fondo baja y se entibia.
      const subject = [0.555, 0.36, 0.05, 0.1], wall = [0.3, 0.05, 0.12, 0.12];
      const f0 = await realShot('FLASH', 'roomLit', false), f1 = await realShot('FLASH', 'roomLit', true, maskOf(near));
      const lightWith = flipAuto03.state().light;
      const f2 = await realShot('FLASH', 'roomLit', true);
      const lightWithout = flipAuto03.state().light;
      const st = (c, r) => { const s = FlipKit.stats(c, r); return { mean: +s.mean.toFixed(1), rb: +(s.r / Math.max(1, s.b)).toFixed(3) }; };
      out.real.flash = { hoy: { subject: st(f0, subject), wall: st(f0, wall) }, silueta: { subject: st(f1, subject), wall: st(f1, wall), mask: lightWith.mask }, sinSilueta: { wall: st(f2, wall), mask: lightWithout.mask } };
      // FLASH con la luz del teléfono encendida de verdad: sin foco pintado.
      const track = vid.srcObject && vid.srcObject.getVideoTracks()[0];
      if (track) {
        const settings = track.getSettings.bind(track);
        Object.defineProperty(track, 'getSettings', { configurable: true, value: () => ({ ...settings(), torch: true }) });
        await realShot('FLASH', 'roomLit', true);
        out.real.torch = flipAuto03.state().light;
        delete track.getSettings;
      }
      // NIGHT: hojas claras y cielo oscuro (criterio de la auditoría: hojas > 2,2 × cielo).
      const outdoor = document.createElement('canvas'); outdoor.width = 640; outdoor.height = 360;
      { const x = outdoor.getContext('2d'); x.fillStyle = 'rgb(40,120,235)'; x.fillRect(0, 0, 640, 160); x.fillStyle = 'rgb(35,110,40)'; x.fillRect(0, 160, 320, 200); x.fillStyle = 'rgb(128,128,128)'; x.fillRect(320, 160, 320, 200); }
      const nightOf = real => {
        flipAuto03.real = real; nightVision.real = real;
        FlipKit.select('AUTO03', 'NIGHT'); _resetCamEngineState();
        for (let i = 0; i < 30; i++) _renderCamEngineFrame(outdoor, 640, 360, ctxD, false, { path: 'preview', now: 5000 + i * 33 });
        return { leaf: +FlipKit.stats(display, [0.05, 0.62, 0.35, 0.3]).mean.toFixed(1), sky: +FlipKit.stats(display, [0.1, 0.05, 0.8, 0.25]).mean.toFixed(1) };
      };
      out.real.night = { hoy: nightOf(false), fase2: nightOf(true) };
      flipAuto03.real = false; nightVision.real = false;
      flipSilhouette.use(() => null);

      // 7 · Sin gráfica pinta el procesador.
      const same = (a, b) => diff(a, b).max === 0;
      const ref = shot(false, 'DAY', 'roomLit', 'preview');
      flipAuto03.off = true;
      let frames = flipAuto03.state().frames;
      _renderCamEngineFrame(FlipKit.paint('roomLit', 0.4, { w: 640, h: 360 }), 640, 360, ctxD, false, { path: 'preview', now: 5000 });
      out.offCpu = same(ref, copy(display)) && flipAuto03.state().frames === frames;
      // · la gráfica se pierde: ese cuadro y los del segundo siguiente, el procesador; luego vuelve.
      shot(true, 'DAY', 'roomLit', 'preview');
      out.loseOk = flipAuto03.lose();
      frames = flipAuto03.state().frames;
      const lostShot = shot(true, 'DAY', 'roomLit', 'preview');
      out.lost = { state: flipAuto03.state(), asCpu: same(ref, lostShot), noFrame: flipAuto03.state().frames === frames };
      await new Promise(r => setTimeout(r, 1200));
      const back = shot(true, 'DAY', 'roomLit', 'preview');
      out.back = { frames: flipAuto03.state().frames - frames, ready: flipAuto03.state().ready, corr: diff(ref, back).corr };
      // · sin WebGL 2 en el navegador.
      flipAuto03.release();
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, attrs) { return type === 'webgl2' ? null : getContext.call(this, type, attrs); };
      const warn = console.warn; console.warn = () => {};
      try {
        const none = shot(true, 'DAY', 'roomLit', 'preview');
        out.noWebgl2 = { failed: flipAuto03.state().failed, asCpu: same(ref, none) };
      } finally { HTMLCanvasElement.prototype.getContext = getContext; console.warn = warn; }
      flipAuto03.off = false;
      return out;
    }, { LIMIT });

    if (process.argv.includes('--print')) for (const row of m.cases) console.log(JSON.stringify(row));
    const worst = key => m.cases.reduce((a, r) => key === 'corr' ? Math.min(a, r.corr) : Math.max(a, r[key]), key === 'corr' ? 1 : 0);
    const summary = { casos: m.cases.length, peorCorrelación: worst('corr'), peorDiferenciaMedia: worst('mad'), peorPorcentajeSobre3: worst('over3'), comoVisor: m.likeVisor, negro: m.black, costo: m.cost, apagada: m.offCpu, perdida: { ...m.lost, state: undefined, lost: m.lost.state.lost }, vuelve: m.back, sinWebgl2: m.noWebgl2,
      fase2: { fábrica: m.real.factory, day: m.real.day.corr, flash: m.real.flash, luzDelTeléfono: m.real.torch && { torch: m.real.torch.torch, lens: m.real.torch.lens }, night: m.real.night } };
    assert.deepEqual(m.bad, [], 'la gráfica pinta como el procesador');
    for (const v of ['DAY', 'FLASH']) {
      const { cpu, gpu } = m.likeVisor[v];
      assert.ok(cpu.every((c, i) => Math.abs(c - gpu[i]) < 0.01) && gpu.every(c => c > 0.95), v + ': foto y vídeo como el visor, igual que antes: ' + JSON.stringify(m.likeVisor[v]));
      assert.ok(Math.abs(m.black[v].cpu[0] - m.black[v].gpu[0]) < 0.3 && m.black[v].gpu[1] <= m.black[v].cpu[1] + 1, v + ': el negro no se levanta: ' + JSON.stringify(m.black[v]));
      assert.ok(m.cost[v].gpu.total < m.cost[v].cpu.total, v + ': la gráfica cuesta menos por cuadro: ' + JSON.stringify(m.cost[v]));
    }
    // Fase 2.
    const r = m.real;
    assert.deepEqual(r.factory, [false, false], 'la fase 2 viene apagada de fábrica');
    assert.ok(r.day.corr > 0.97 && r.day.corr < 0.9999, 'DAY fase 2: la misma imagen con otra electrónica: ' + JSON.stringify(r.day));
    assert.ok(r.flash.silueta.mask && !r.flash.sinSilueta.mask, 'FLASH fase 2 usa la silueta si la hay: ' + JSON.stringify(r.flash));
    assert.ok(r.flash.silueta.wall.mean < r.flash.hoy.wall.mean * 0.75 && r.flash.silueta.wall.rb > r.flash.hoy.wall.rb + 0.05, 'FLASH fase 2: el fondo baja y se entibia: ' + JSON.stringify(r.flash));
    assert.ok(r.flash.silueta.subject.mean > r.flash.hoy.subject.mean * 0.8, 'FLASH fase 2: lo cercano conserva la luz: ' + JSON.stringify(r.flash));
    assert.ok(r.flash.sinSilueta.wall.mean < r.flash.hoy.wall.mean && r.flash.sinSilueta.wall.rb > r.flash.hoy.wall.rb, 'FLASH fase 2 sin silueta: fondo más oscuro y cálido: ' + JSON.stringify(r.flash));
    if (r.torch) assert.ok(r.torch.torch && r.torch.lens[0] === 0, 'FLASH fase 2 con la luz del teléfono: sin foco pintado: ' + JSON.stringify(r.torch));
    assert.ok(r.night.hoy.leaf < r.night.hoy.sky && r.night.fase2.leaf > 2.2 * r.night.fase2.sky, 'NIGHT fase 2: hojas claras y cielo oscuro: ' + JSON.stringify(r.night));
    assert.equal(m.offCpu, true, 'apagada, pinta el procesador');
    assert.ok(m.loseOk && m.lost.asCpu && m.lost.noFrame && m.lost.state.lost === 1, 'perdida, pinta el procesador: ' + JSON.stringify(m.lost));
    assert.ok(m.back.ready && m.back.frames === 1 && m.back.corr > LIMIT.corr, 'la gráfica vuelve: ' + JSON.stringify(m.back));
    assert.ok(m.noWebgl2.failed && m.noWebgl2.asCpu, 'sin WebGL 2, el procesador: ' + JSON.stringify(m.noWebgl2));
    assert.deepEqual(errors, []);
    console.log('PASS · auto03', JSON.stringify(summary));
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
