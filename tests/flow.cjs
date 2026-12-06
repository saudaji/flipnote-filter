// FLOW en la gráfica (docs/flow.js): los glifos se mueven con el movimiento real de la imagen.
// Lo que tiene que seguir siendo verdad, medido:
//   · una barra que se mueve 6 puntos por cuadro, sin persona: los glifos nacen en ella y avanzan con
//     ella, (6, 0) por cuadro con error < 20 %; en vertical, (0, 6); la barra quieta no pinta nada;
//   · con una silueta quieta, los glifos nacen en la banda del aura (de su ancho: S < L);
//   · una mano que se mueve DENTRO de la silueta suelta glifos que van con ella;
//   · la estela se apaga sin cambiar de tono ni de saturación (luz lineal, multiplicando);
//   · cada mando sigue haciendo lo suyo (DENSITY, FILL, DIM, TRAIL);
//   · en la app, FLOW dibuja con la gráfica y la foto sale como el visor; y la barra, pasando por la
//     cámara de la app (sin persona), da glifos a 6 puntos por cuadro;
//   · lo que cuesta un cuadro, contra el dibujo de siempre (informativo).
//   FLIP_URL=http://127.0.0.1:8760 node tests/flow.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { launch, openFlip } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
// Los toques van por el DOM (como el lanzador los recibe): así la prueba corre también con
// FLIP_ENGINE=webkit cuando la sesión del equipo está bloqueada y ese motor no acepta toques de puntero.
const tap = (page, selector) => page.evaluate(sel => document.querySelector(sel).click(), selector);
const openModule = async (page, key) => { await tap(page, '#shellModule'); await tap(page, '#shellLauncher [data-module="' + key + '"]'); };

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 }, boot: false });
    await page.waitForSelector('#btnSplashOriginal');
    await tap(page, '#btnSplashOriginal');
    await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
    await openModule(page, 'sflow');
    await page.waitForFunction(() => activeTab === 'sflow' && window.FlipFlow && window._sfStepHelpers, null, { timeout: 15000 });
    await tap(page, '#shellBack');
    await page.waitForFunction(() => activeTab === 'cam');
    await page.evaluate(() => {
      const W = 480, H = 360;
      const canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d', { willReadFrequently: true }); };
      const out = canvas(), src = canvas();
      window.__f = {
        W, H, out, src,
        // un cuadro: la cámara es «src» (W × H, como el lienzo: un punto de cámara = un punto de lienzo)
        frame(k, o = {}) {
          const ok = FlipFlow.frame(out, { source: src.canvas, sw: W, sh: H, stamp: k + 1, now: k * 1000 / 30, mask: null, aura: 12, ink: '#ff6d00', eff: { density: 8, fill: 35, thresh: 50, dim: 60, trail: 45, ...(o.eff || {}) }, trail: 45, rms: 0, ...o });
          if (!ok) throw new Error('FLOW sin gráfica: ' + JSON.stringify(FlipFlow.stats()));
        },
        // desplazamiento medio, por cuadro, de los glifos vivos en los dos sondeos (los mismos, sin renacer)
        motion(a, b) {
          const prev = new Map(a.particles.map(p => [p.k, p])), d = [];
          for (const p of b.particles) { const q = prev.get(p.k); if (q && p.age > q.age) d.push([p.x - q.x, p.y - q.y]); }
          const mean = [0, 1].map(i => d.reduce((s, v) => s + v[i], 0) / Math.max(1, d.length));
          return { n: d.length, mean: mean.map(v => +v.toFixed(2)) };
        },
        // una silueta: máscara y distancia al borde (la misma cuenta que usa FLOW)
        silhouette(paint) {
          const mw = 240, mh = 180, c = document.createElement('canvas'); c.width = mw; c.height = mh;
          const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; x.fillRect(0, 0, mw, mh); x.fillStyle = '#fff'; paint(x, mw, mh);
          const d = x.getImageData(0, 0, mw, mh).data, mask = new Float32Array(mw * mh);
          for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4] / 255;
          const v = _sfStepHelpers.buildVectors(mask, mw, mh, 22, 0.5);
          return { mask, dist: v.dist.slice(), mw, mh };
        },
      };
    });

    // ── 1 · La barra de 6 puntos por cuadro, sin persona ──
    const bar = await page.evaluate(() => {
      const { W, H, src } = __f, x = src;
      const run = (vx, vy) => {
        FlipFlow.reset();
        const snaps = [];
        for (let k = 0; k < 30; k++) {
          x.fillStyle = '#202020'; x.fillRect(0, 0, W, H); x.fillStyle = '#e8e8e8';
          if (vy) x.fillRect(80, 40 + vy * k, 240, 30); else x.fillRect(60 + vx * k, 80, 40, 200);
          __f.frame(k);
          if (k === 20 || k === 21) snaps.push(FlipFlow.probe());
        }
        const m = __f.motion(snaps[0], snaps[1]), ps = snaps[1].particles;
        const box = vy ? [80, 40 + vy * 21, 320, 70 + vy * 21] : [60 + vx * 21, 80, 100 + vx * 21, 280];
        const near = ps.filter(p => p.x > box[0] - 16 && p.x < box[2] + 16 && p.y > box[1] - 16 && p.y < box[3] + 16).length;
        return { vivos: ps.length, medidos: m.n, porCuadro: m.mean, enLaBarra: +(near / Math.max(1, ps.length)).toFixed(3), movimiento: ps.filter(p => p.kind === 'movimiento').length };
      };
      return { horizontal: run(6, 0), vertical: run(0, 6), quieta: run(0, 0) };
    });
    const h = bar.horizontal, v = bar.vertical;
    assert.ok(h.medidos > 50, 'la barra suelta glifos: ' + JSON.stringify(h));
    assert.ok(Math.abs(h.porCuadro[0] - 6) < 1.2 && Math.abs(h.porCuadro[1]) < 1.2, 'los glifos avanzan (6, 0) por cuadro, error < 20 %: ' + JSON.stringify(h));
    assert.ok(Math.abs(v.porCuadro[1] - 6) < 1.2 && Math.abs(v.porCuadro[0]) < 1.2, 'en vertical, (0, 6): ' + JSON.stringify(v));
    assert.ok(h.enLaBarra > 0.95 && v.enLaBarra > 0.95, 'los glifos van en la barra, no en el fondo: ' + JSON.stringify(bar));
    assert.equal(bar.quieta.vivos, 0, 'la barra quieta y sin persona no pinta glifos');
    step('barra de 6 puntos por cuadro: los glifos van con ella', bar);

    // ── 2 · Silueta quieta: los glifos nacen en la banda del aura ──
    const aura = await page.evaluate(() => {
      const { W, H, src } = __f;
      src.fillStyle = '#404040'; src.fillRect(0, 0, W, H);
      const sil = __f.silhouette((x, w, h) => { x.beginPath(); x.arc(w / 2, h / 2, h * 0.3, 0, Math.PI * 2); x.fill(); });
      const R = H * 0.3, cx = W / 2, cy = H / 2;       // (la máscara cubre todo el cuadro: 1 punto de máscara = 2 de lienzo)
      const run = size => {
        FlipFlow.reset();
        for (let k = 0; k < 24; k++) __f.frame(k, { ...sil, seq: 1, aura: size });
        const ps = FlipFlow.probe().particles;
        const r = ps.map(p => Math.hypot(p.x - cx, p.y - cy));
        return { vivos: ps.length, contorno: ps.filter(p => p.kind === 'contorno').length, dentroMax: +(R - Math.min(...r)).toFixed(1), fueraMax: +(Math.max(...r) - R).toFixed(1) };
      };
      return { S: run(6), L: run(22) };
    });
    assert.ok(aura.S.vivos > 40 && aura.S.contorno === aura.S.vivos, 'con la silueta quieta, todos nacen en el contorno: ' + JSON.stringify(aura.S));
    assert.ok(aura.S.dentroMax <= 2 * 6 + 6, 'S: dentro de su banda (6 puntos de máscara = 12 de lienzo): ' + JSON.stringify(aura.S));
    assert.ok(aura.L.dentroMax > aura.S.dentroMax + 10 && aura.L.vivos > aura.S.vivos, 'L ensancha la banda: ' + JSON.stringify(aura));
    step('silueta quieta: glifos en la banda del aura, de su ancho', aura);

    // ── 3 · Una mano que se mueve dentro de la silueta ──
    const hand = await page.evaluate(() => {
      const { W, H, src } = __f;
      const sil = __f.silhouette((x, w, h) => x.fillRect(w * 0.15, h * 0.1, w * 0.7, h * 0.85));
      FlipFlow.reset();
      const snaps = [];
      for (let k = 0; k < 26; k++) {
        src.fillStyle = '#5a4a40'; src.fillRect(0, 0, W, H);
        src.fillStyle = '#e8c8a8'; src.fillRect(150 + 5 * k, 150, 40, 50);   // la mano: 5 puntos por cuadro
        __f.frame(k, { ...sil, seq: 2, aura: 6, eff: { fill: 0 } });
        if (k === 22 || k === 23) snaps.push(FlipFlow.probe());
      }
      const moving = s => ({ ...s, particles: s.particles.filter(p => p.kind === 'movimiento') });
      const m = __f.motion(moving(snaps[0]), moving(snaps[1]));
      const ps = moving(snaps[1]).particles;
      return { glifosDelMovimiento: ps.length, porCuadro: m.mean, enLaMano: +(ps.filter(p => p.x > 150 + 5 * 23 - 16 && p.x < 190 + 5 * 23 + 16 && p.y > 134 && p.y < 216).length / Math.max(1, ps.length)).toFixed(3) };
    });
    assert.ok(hand.glifosDelMovimiento > 20 && hand.enLaMano > 0.95, 'la mano suelta glifos dentro de la silueta: ' + JSON.stringify(hand));
    assert.ok(Math.abs(hand.porCuadro[0] - 5) < 1 && Math.abs(hand.porCuadro[1]) < 1, 'y van con ella: ' + JSON.stringify(hand));
    step('una mano que se mueve dentro de la silueta suelta glifos que van con ella', hand);

    // ── 4 · La estela se apaga sin cambiar de tono ──
    const trail = await page.evaluate(() => {
      const { W, H, src, out } = __f;
      FlipFlow.reset();
      const eff = { dim: 0, trail: 100, fill: 0 };
      let k = 0;
      for (; k < 12; k++) { src.fillStyle = '#000'; src.fillRect(0, 0, W, H); src.fillStyle = '#fff'; src.fillRect(60 + 6 * k, 80, 40, 200); __f.frame(k, { eff, trail: 100 }); }
      for (; k < 64; k++) __f.frame(k, { eff, trail: 100 });        // quieta: nada nuevo nace y los glifos se apagan (viven ≤ 1,6 s)
      const alive = FlipFlow.probe().particles.length;
      const shots = [];
      for (let i = 0; i < 6; i++) { __f.frame(k++, { eff, trail: 100 }); shots.push(out.getImageData(0, 0, W, H).data); }
      // los puntos de la estela con luz en el primero; su tono (g/r, b/r) y saturación cuadro a cuadro
      const pts = [];
      for (let i = 0; i < shots[0].length; i += 4) if (shots[0][i] > 30) pts.push(i);
      const series = shots.map(d => { let r = 0, g = 0, b = 0; for (const i of pts) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } return { r: r / pts.length, gr: g / r, br: b / r }; });
      return { vivos: alive, puntos: pts.length, brillo: series.map(s => +s.r.toFixed(1)), gr: series.map(s => +s.gr.toFixed(3)), br: series.map(s => +s.br.toFixed(3)) };
    });
    assert.equal(trail.vivos, 0, 'pasada su vida, no queda ningún glifo');
    assert.ok(trail.puntos > 200, 'queda estela: ' + trail.puntos);
    assert.ok(trail.brillo.every((b, i) => i === 0 || b < trail.brillo[i - 1]), 'la estela se apaga: ' + trail.brillo);
    assert.ok(Math.max(...trail.gr) - Math.min(...trail.gr) < 0.03 && Math.max(...trail.br) - Math.min(...trail.br) < 0.03, 'sin cambiar de tono al apagarse: ' + JSON.stringify(trail));
    step('la estela se apaga en luz lineal, sin cambiar de tono', trail);

    // ── 5 · Los mandos ──
    const knobs = await page.evaluate(() => {
      const { W, H, src, out } = __f;
      const sil = __f.silhouette((x, w, h) => { x.beginPath(); x.arc(w / 2, h / 2, h * 0.38, 0, Math.PI * 2); x.fill(); });
      src.fillStyle = '#707070'; src.fillRect(0, 0, W, H);
      const mean = (x0, y0, x1, y1) => { const d = out.getImageData(x0, y0, x1 - x0, y1 - y0).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 4) / 3; };
      const run = (eff, n = 10) => { FlipFlow.reset(); for (let k = 0; k < n; k++) __f.frame(k, { ...sil, seq: 3, aura: 6, eff, trail: eff.trail == null ? 45 : eff.trail }); };
      run({ density: 12 }); const cell = FlipFlow.probe().cell;
      run({ fill: 0 }); const fill0 = mean(210, 150, 270, 210);
      run({ fill: 100 }); const fill100 = mean(210, 150, 270, 210);
      run({ dim: 0, fill: 0 }); const dim0 = mean(0, 0, 60, 60);
      run({ dim: 100, fill: 0 }); const dim100 = mean(0, 0, 60, 60);
      return { celda12: cell, relleno: [+fill0.toFixed(1), +fill100.toFixed(1)], fondo: [+dim0.toFixed(1), +dim100.toFixed(1)] };
    });
    assert.equal(knobs.celda12, 12, 'DENSITY es el tamaño de la casilla');
    assert.ok(knobs.relleno[1] > knobs.relleno[0] + 4, 'FILL enciende el interior: ' + knobs.relleno);
    assert.ok(knobs.fondo[0] < 1 && Math.abs(knobs.fondo[1] - 112) < 3, 'DIM: 0 apaga la cámara de fondo y 100 la deja tal cual: ' + knobs.fondo);
    const trailKnob = await page.evaluate(() => {
      const { W, H, src, out } = __f;
      const lit = () => { const d = out.getImageData(0, 0, W, H).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 40) n++; return n; };
      const run = trail => {
        FlipFlow.reset();
        const eff = { dim: 0, trail, fill: 0 };
        let k = 0;
        for (; k < 12; k++) { src.fillStyle = '#000'; src.fillRect(0, 0, W, H); src.fillStyle = '#fff'; src.fillRect(60 + 6 * k, 80, 40, 200); __f.frame(k, { eff, trail }); }
        __f.frame(k, { eff, trail });
        return lit();
      };
      return { sin: run(0), con: run(90) };
    });
    assert.ok(trailKnob.con > trailKnob.sin * 1.5, 'TRAIL deja estela; a cero, no: ' + JSON.stringify(trailKnob));
    step('los mandos: DENSITY, FILL, DIM y TRAIL', { ...knobs, estela: trailKnob });

    // ── 6 · Lo que cuesta un cuadro (con la gráfica esperada al final) ──
    const cost = await page.evaluate(() => {
      const { W, H, src, out } = __f;
      FlipFlow.reset();
      const t = [];
      for (let k = 0; k < 60; k++) {
        src.fillStyle = '#202020'; src.fillRect(0, 0, W, H); src.fillStyle = '#e8e8e8'; src.fillRect(60 + 6 * (k % 40), 80, 40, 200);
        const t0 = performance.now(); __f.frame(k); out.getImageData(0, 0, 1, 1); t.push(performance.now() - t0);
      }
      t.sort((a, b) => a - b);
      return { medianaMs: +t[30].toFixed(2), p90Ms: +t[54].toFixed(2), lienzo: W + '×' + H };
    });
    step('costo por cuadro (480 × 360, esperando a la gráfica)', cost);

    // ── 7 · En la app: FLOW dibuja con la gráfica y la foto sale como el visor ──
    await openModule(page, 'sflow');
    await page.waitForFunction(() => FlipFlow.stats().frames > 30, null, { timeout: 15000 });
    const app = await page.evaluate(() => ({ ...FlipFlow.stats(), lienzo: [sflowCanvas.width, sflowCanvas.height] }));
    assert.ok(app.gpu && !app.failed, 'FLOW en la gráfica: ' + JSON.stringify(app));
    const download = page.waitForEvent('download', { timeout: 10000 });
    const viewer = await page.evaluate(() => { const c = document.getElementById('sflowCanvas'); return c.toDataURL('image/png'); });
    await tap(page, '#btnSflowSnap');
    const file = await (await download).path();
    const same = await page.evaluate(async ([jpg, png]) => {
      const load = async src => { const im = new Image(); im.src = src; await im.decode(); return im; };
      const [a, b] = await Promise.all([load('data:image/jpeg;base64,' + jpg), load(png)]);
      const read = im => { const c = document.createElement('canvas'); c.width = 96; c.height = Math.round(96 * im.height / im.width); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height).data; };
      const da = read(a), db = read(b); let s = 0, m = 0; for (let i = 0; i < da.length; i += 4) { s += Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]); m += db[i] + db[i + 1] + db[i + 2]; }
      return { tamaño: [a.width, a.height], difMedia: +(s / (da.length / 4) / 3).toFixed(1), brilloVisor: +(m / (db.length / 4) / 3).toFixed(1) };
    }, [fs.readFileSync(file).toString('base64'), viewer]);
    assert.deepEqual(same.tamaño, app.lienzo, 'la foto tiene el tamaño del visor');
    assert.ok(same.difMedia < 14, 'la foto es lo que se ve (los glifos se mueven entre la vista y el disparo): ' + JSON.stringify(same));
    step('en la app: FLOW con la gráfica, la foto como el visor', { ...app, foto: same });

    assert.deepEqual(errors, [], 'sin errores de página');

    // ── 8 · La barra a través de la cámara de la app (sin persona): 6 puntos de lienzo por cuadro ──
    {
      const { page: p2, errors: e2, context } = await openFlip(browser, { sceneCamera: { scene: 'flat', w: 1280, h: 720, fps: 30, options: { value: 32 } }, boot: false });
      await p2.waitForSelector('#btnSplashOriginal');
      await tap(p2, '#btnSplashOriginal');
      await p2.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
      await openModule(p2, 'sflow');
      await p2.waitForFunction(() => window.FlipFlow && FlipFlow.stats().frames > 5, null, { timeout: 15000 });
      const scale = await p2.evaluate(() => Math.max(sflowCanvas.width / 1280, sflowCanvas.height / 720));
      // la cámara pinta la barra: V puntos de cámara por cuadro (a 30 por segundo); en el lienzo, 6
      await p2.evaluate(V => {
        const real = FlipScenes.draw, t0 = performance.now();
        FlipScenes.draw = (ctx, w, h, name, t, o) => { if (name !== 'flat') return real(ctx, w, h, name, t, o); ctx.fillStyle = '#202020'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#e8e8e8'; ctx.fillRect(((performance.now() - t0) / 1000 * 30 * V) % (w + 200) - 100, h * 0.2, 60, h * 0.6); };
      }, 6 / scale);
      await p2.waitForTimeout(1200);
      const windows = [];
      for (let i = 0; i < 6; i++) {
        windows.push(await p2.evaluate(async () => {
          const a = FlipFlow.probe(), t0 = performance.now();
          await new Promise(r => setTimeout(r, 500));
          const b = FlipFlow.probe(), dt = (performance.now() - t0) / 1000, prev = new Map(a.particles.map(p => [p.k, p])), d = [];
          for (const p of b.particles) { const q = prev.get(p.k); if (q && p.age > q.age) d.push([(p.x - q.x) / dt / 30, (p.y - q.y) / dt / 30]); }
          return { n: d.length, porCuadro: [0, 1].map(i => +(d.reduce((s, v) => s + v[i], 0) / Math.max(1, d.length)).toFixed(2)) };
        }));
        await p2.waitForTimeout(100);
      }
      const valid = windows.filter(w => w.n > 300).map(w => w.porCuadro).sort((x, y) => x[0] - y[0]);
      assert.ok(valid.length >= 2, 'la barra soltó glifos en la app: ' + JSON.stringify(windows));
      const med = valid[valid.length >> 1];
      assert.ok(Math.abs(med[0] - 6) < 1.2 && Math.abs(med[1]) < 1.2, 'en la app, los glifos van (6, 0) por cuadro, error < 20 %: ' + JSON.stringify(windows));
      assert.deepEqual(e2, [], 'sin errores de página');
      step('en la app, la barra sin persona: glifos a 6 puntos por cuadro (ventanas de 0,5 s)', { mediana: med, ventanas: windows });
      await context.close();
    }
    console.log('FLOW PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
