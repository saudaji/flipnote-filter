// Regresión de OSCAM · VECTOR: geometría del trazo, estabilidad, fósforo y el haz (luz según la
// velocidad, esquinas sin punto pegado, sobreimpulso, cola larga, cruces hacia blanco, negro limpio).
//   FLIP_URL=http://127.0.0.1:8760 node tests/vector-beam.cjs [--print]
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip } = require('./lib/harness.cjs');

async function main() {
  const browser = await launch();
  try {
    // Las sondas entregan escenas al haz y leen su estado directamente.
    const { page, errors } = await openFlip(browser, { todoCargado: true });
    const m = await page.evaluate(() => {
      FlipKit.hold();
      FlipKit.select('OSCAM', 'STD');
      let base = 0;
      const scope = () => opticalScopes.get(ctxD).vector;
      const run = (scene, frames, options, each) => {
        base += 100000;   // un salto de reloj reinicia el fósforo entre pruebas
        for (let i = 0; i < frames; i++) {
          FlipKit.frame(scene, i / 30, base + i * 1000 / 30, options);
          if (each) each(i, scope());
        }
        return scope();
      };
      const out = {};
      // 1 · Círculo: un solo trazo cerrado, redondo y sin línea doble.
      let V = run('circle', 20);
      const { cols, rows } = V;
      const main = V.chains[0];
      const cx = 0.5 * (cols - 1), cy = 0.5 * (rows - 1), r = 0.3 * (rows - 1);
      let sq = 0, worst = 0;
      for (let i = 0; i < main.points.length; i += 2) {
        const d = Math.hypot(main.points[i] - cx, main.points[i + 1] - cy) - r;
        sq += d * d; worst = Math.max(worst, Math.abs(d));
      }
      out.circleChains = V.chains.length; out.circleClosed = main.closed;
      out.circleRms = Math.sqrt(sq / (main.points.length / 2)) / r; out.circleWorst = worst / r;
      out.circleLength = main.length / (2 * Math.PI * r);
      // 2 · Diagonal de bajo contraste (118 frente a 136 de 255): continua y recta.
      V = run('diagonal', 20);
      const ax = 0.1 * (cols - 1), ay = 0.9 * (rows - 1), bx = 0.9 * (cols - 1), by = 0.1 * (rows - 1);
      const all = V.chains.flatMap(c => { const q = []; for (let i = 0; i < c.points.length; i += 2) q.push([c.points[i], c.points[i + 1]]); return q; });
      let covered = 0, off = 0, on = 0;
      for (let k = 0; k <= 100; k++) {
        const t = 0.06 + 0.88 * k / 100, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
        if (all.some(q => Math.hypot(q[0] - x, q[1] - y) < 1.5)) covered++;
      }
      const len = Math.hypot(bx - ax, by - ay);
      for (const q of all) {
        const t = ((q[0] - ax) * (bx - ax) + (q[1] - ay) * (by - ay)) / (len * len);
        if (t < 0.06 || t > 0.94) continue;
        const d = Math.abs((q[0] - ax) * (by - ay) - (q[1] - ay) * (bx - ax)) / len;
        if (d < 4) { off += d * d; on++; }
      }
      out.diagonalCovered = covered / 101; out.diagonalRms = Math.sqrt(off / Math.max(1, on));
      // 3 · Dos objetos: dos trazos y nada encendido entre ellos (el haz salta apagado).
      V = run('two', 20);
      out.twoChains = V.chains.length; out.twoClosed = V.chains.every(c => c.closed);
      out.gapMax = FlipKit.stats(display, [0.46, 0.1, 0.13, 0.8]).max;
      out.traceMax = FlipKit.stats(display, [0.1, 0.25, 0.3, 0.5]).max;
      // Punto de permanencia: la esquina del cuadrado recibe más luz que el centro de un lado.
      const sum = rect => { const s = FlipKit.stats(display, rect); return s.mean; };
      out.cornerOverEdge = sum([0.62 - 0.012, 0.3 - 0.016, 0.024, 0.032]) / sum([0.74 - 0.012, 0.3 - 0.016, 0.024, 0.032]);
      // 4 · Objeto quieto con ruido de sensor: el contorno no hierve.
      let previous = null, drift = 0, pairs = 0, lengths = [], counts = [], start = [], flicker = 0, lastLuma = null;
      run('cupNoise', 45, null, (i, S) => {
        if (i < 15) return;
        const pts = S.chains.flatMap(c => { const q = []; for (let k = 0; k < c.points.length; k += 2) q.push([c.points[k], c.points[k + 1]]); return q; });
        lengths.push(S.total); counts.push(S.chains.length); start.push([S.chains[0].points[0], S.chains[0].points[1]]);
        if (previous) for (const q of pts) { let best = 99; for (const o of previous) { const d = Math.hypot(q[0] - o[0], q[1] - o[1]); if (d < best) best = d; } drift += best; pairs++; }
        previous = pts;
        const luma = FlipKit.luma(display, null, [128, 96]);
        if (lastLuma) { let d = 0; for (let p = 0; p < luma.length; p++) d += Math.abs(luma[p] - lastLuma[p]); flicker = Math.max(flicker, d / luma.length); }
        lastLuma = luma;
      });
      out.noiseDrift = drift / pairs;
      out.noiseLength = (Math.max(...lengths) - Math.min(...lengths)) / Math.max(...lengths);
      out.noiseCounts = [Math.min(...counts), Math.max(...counts)];
      out.noiseStart = Math.max(...start.map(q => Math.hypot(q[0] - start[0][0], q[1] - start[0][1])));
      out.noiseFlicker = flicker;
      // 5 · Entra y sale: responde en el mismo cuadro y el fósforo se apaga solo.
      const below = [0, 0.12, 1, 0.88];   // deja fuera el rótulo del modo
      const idle = FlipKit.stats(FlipKit.frame('enterExit', 0, (base += 100000), null), below).max;
      const seenAt = {};
      run('enterExit', 100, null, (i, S) => {
        const t = i / 30;
        if (i === 45) {
          const discX = (-0.2 * 479 + (639 + 0.4 * 479) * (t - 0.5) / 2) / 639 * (S.cols - 1);
          const c = S.chains[0]; let mx = 0; for (let k = 0; k < c.points.length; k += 2) mx += c.points[k]; mx /= c.points.length / 2;
          out.trackError = Math.abs(mx - discX) / (S.cols - 1);
        }
        if (i === 76 || i === 78 || i === 90 || i === 99) seenAt[i] = { max: FlipKit.stats(display, below).max, chains: S.chains.length };
      });
      out.idleMax = idle; out.afterExit = seenAt;
      // Sin trazos: el fondo (negro + retícula) lejos de todo, para saber si el halo lo levanta.
      base += 100000; for (let i = 0; i < 8; i++) FlipKit.frame('flat', i / 30, base + i * 33.3, { value: 128 });
      out.emptyFloor = FlipKit.stats(display, [0.02, 0.8, 0.12, 0.12]).mean;
      run('two', 20);
      out.twoFloor = FlipKit.stats(display, [0.02, 0.8, 0.12, 0.12]).mean;
      out.nearTrace = FlipKit.stats(display, [0.86 + 24 / display.width, 0.42, 4 / display.width, 0.12]).mean;
      // 6 · ESTABILIDAD. Una habitación quieta vista por una cámara de verdad (ruido y exposición que
      // respira): a 100 el trazo no se mueve; al bajarla se suelta, pero la figura se sigue reconociendo.
      const near = (a, b) => { let sum = 0, n = 0; for (let i = 0; i < a.length; i += 6) { let best = 1e9; for (let j = 0; j < b.length; j += 2) { const d = (a[i] - b[j]) ** 2 + (a[i + 1] - b[j + 1]) ** 2; if (d < best) best = d; } sum += Math.sqrt(best); n++; } return n ? sum / n : 0; };
      const steady = (scene, level) => {
        oscamStabilityVal = level;
        let prev = null, drift = 0, pairs = 0, births = 0, alive = 0, last = 0, lit = null, flick = 0, lastLuma = null;
        const S = run(scene, 50, null, (i, V) => {
          if (i < 20) return;
          const pts = []; for (const c of V.chains) for (let k = 0; k < c.points.length; k += 2) pts.push(c.points[k], c.points[k + 1]);
          if (prev) { drift += 0.5 * (near(pts, prev) + near(prev, pts)); pairs++; births += Math.abs(V.chains.length - last); alive += Math.max(1, V.chains.length); }
          prev = pts; last = V.chains.length;
          const luma = FlipKit.luma(display, null, [128, 96]);
          if (lastLuma) { let d = 0; for (let p = 0; p < luma.length; p++) d += Math.abs(luma[p] - lastLuma[p]); flick += d / luma.length; }
          lastLuma = luma; lit = luma;
        });
        return { chamfer: drift / pairs, births: births / alive, flick: flick / pairs, lit, cols: S.cols };
      };
      const room100 = steady('roomNoise', 100), room0 = steady('roomNoise', 0), cup100 = steady('cup', 100), cup0 = steady('cup', 0);
      oscamStabilityVal = 100;
      out.stable = { cup: cup100.chamfer, room: room100.chamfer, births: room100.births, roomLoose: room0.chamfer };
      // con la escena quieta del todo (sin ruido), lo que se mueve en pantalla es solo lo que pone el mando
      out.loose = { still: cup100.flick, moving: cup0.flick };
      // reconocible: lo encendido a 0 cae cerca de lo encendido a 100 (a 128 de ancho, 12 celdas son ~7 puntos)
      // (lo «encendido»: a medio camino entre el fondo y el trazo más brillante)
      let fondo = Infinity, pico = 0; for (const v of cup100.lit) { if (v < fondo) fondo = v; if (v > pico) pico = v; }
      const umbral = fondo + (pico - fondo) * 0.4;
      let lit0 = 0, close0 = 0;
      for (let y = 0; y < 96; y++) for (let x = 0; x < 128; x++) {
        if (cup0.lit[y * 128 + x] < umbral) continue;
        lit0++;
        let hit = false;
        for (let dy = -8; dy <= 8 && !hit; dy++) for (let dx = -8; dx <= 8 && !hit; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < 128 && yy < 96 && cup100.lit[yy * 128 + xx] >= umbral) hit = true; }
        if (hit) close0++;
      }
      out.recognizable = lit0 ? close0 / lit0 : 0;
      // 7 · El haz, medido en la luz lineal del fósforo (gráfica): trazos sintéticos en un visor aparte.
      out.gl = scope().beam.mode === 'gl';
      if (out.gl) {
        const W = 1024, H = 768, palette = _oscamColorBasis(), core = Math.max(1.1, W / 850) * (0.55 + oscamDetailVal / 65), sigma = core * 0.38;
        const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d', { willReadFrequently: true });
        const st = {}, VV = {}; opticalScopes.set(x, st);
        const draw = (lines, now, reset) => drawBeamGL(st, VV, lines.map(l => ({ line: Float32Array.from(l.p), closed: !!l.closed, level: 0 })), x, W, H, now, 1 / 30, reset, 1, palette, core);
        const band = (E, x0, x1, y) => { let s = 0; const r = Math.ceil(6 * sigma); for (let yy = Math.round(y - r); yy <= Math.round(y + r); yy++) for (let xx = Math.round(x0); xx < Math.round(x1); xx++) s += E.e[yy * E.w + xx]; return s / (Math.round(x1) - Math.round(x0)); };
        // 7a · un tramo del doble de largo deja la mitad de luz por unidad de largo (por debajo del codo);
        //      muy por encima del codo, la velocidad máxima iguala a los dos
        const ratio = L => { draw([{ p: [100, 200, 100 + L, 200] }, { p: [100, 500, 100 + 2 * L, 500] }], 1e7 + L * 1e4, true); const E = opticalScopeEnergy(x); return band(E, 100 + 0.6 * L, 100 + 1.4 * L, 500) / band(E, 100 + 0.3 * L, 100 + 0.7 * L, 200); };
        out.lengthLaw = { short: ratio(4), long: ratio(128) };
        // 7b · esquina de un cuadrado: el haz frena en el giro (más luz) pero no deja un punto redondo:
        //      por fuera de la esquina, a 3 px por la bisectriz, nada
        const x0 = 300, y0 = 200, s = 320, square = [{ p: [x0, y0, x0 + s, y0, x0 + s, y0 + s, x0, y0 + s], closed: true }];
        for (let i = 0; i < 6; i++) draw(square, 2e7 + i * 33.33, i === 0);
        let E = opticalScopeEnergy(x);
        const at = (px, py) => E.e[Math.round(py) * E.w + Math.round(px)];
        let line = 0; for (let d = -4; d <= 4; d++) line = Math.max(line, at(x0 + d, y0 + s / 2));
        let turn = 0; for (let yy = y0 + s - 10; yy <= y0 + s + 3; yy++) for (let xx = x0 + s - 10; xx <= x0 + s + 3; xx++) turn = Math.max(turn, at(xx, yy));
        out.corner = { turn: turn / line, outside: at(x0 + s + 3 * 0.7071, y0 + s + 3 * 0.7071) / line };
        // 7c · sobreimpulso del amplificador: el haz se pasa del quiebre, poco
        const beam = vectorBeamDrive({}, [{ line: Float32Array.from(square[0].p), closed: true, current: 1, sigma }], W / 192, sigma);
        let over = 0; for (let i = 0; i < beam.count; i++) over = Math.max(over, beam.data[6 * i + 3] - (y0 + s));
        out.corner.overshoot = over;
        // 7d · cola del fósforo: el cuadrado se va; la luz que queda no cae como una sola exponencial
        const E0 = at(x0, y0 + s / 2), tail = {};
        for (let i = 1; i <= 24; i++) { draw([], 2e7 + (5 + i) * 33.33, false); if (i === 1 || i === 2 || i === 9 || i === 24) { E = opticalScopeEnergy(x); tail[i] = at(x0, y0 + s / 2) / E0; } }
        const tauEff = 33.33 / Math.log(tail[1] / tail[2]);
        out.tail = { t33: tail[1], t300: tail[9], t800: tail[24], single300: tail[1] * Math.exp(-(300 - 33.33) / tauEff) };
        // 7e · donde se cruzan dos trazos el color va hacia blanco (rojo sube más que verde), sin pasarse
        draw([{ p: [100, 384, 900, 384] }, { p: [500, 100, 500, 700] }], 3e7, true);
        const d = x.getImageData(0, 0, W, H).data, rgb = (px, py) => { const i = 4 * (py * W + px); return [d[i], d[i + 1], d[i + 2]]; };
        out.cross = { single: rgb(300, 384), both: rgb(500, 384) };
        opticalScopes.delete(x);
      }
      // 7f · Foto y video salen como el visor: la misma escena quieta, vista en el visor, en una foto
      //      suelta (sin historia: recibe la luz de un trazo asentado) y en un video que lleva un rato.
      {
        run('cup', 20);
        const view = FlipKit.luma(display, [0, 0.12, 1, 0.88], [128, 84]);
        const photo = FlipKit.exportFrame('cup', 0, base + 20 * 33.3, null, 'max');
        const shot = FlipKit.luma(photo, [0, 0.12, 1, 0.88], [128, 84]);
        const reel = document.createElement('canvas');
        for (let i = 0; i < 12; i++) FlipKit.exportFrame('cup', i / 30, base + 30000 + i * 33.3, null, 'high', reel);
        const clip = FlipKit.luma(reel, [0, 0.12, 1, 0.88], [128, 84]);
        const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
        out.capture = { photo: [photo.width, photo.height], photoCorr: FlipKit.correlation(view, shot), photoMean: mean(shot) / mean(view), videoCorr: FlipKit.correlation(view, clip), videoMean: mean(clip) / mean(view) };
      }
      // 8 · Sin gráfica de coma flotante queda el trazo de lienzo 2D, y sigue trazando.
      const was = beamGL.failed;
      beamGL.failed = true; const keep = beamGL.gl; beamGL.gl = null;
      run('two', 6);
      out.fallback = { mode: scope().beam.mode, traceMax: FlipKit.stats(display, [0.1, 0.25, 0.3, 0.5]).max };
      beamGL.failed = was; beamGL.gl = keep;
      return out;
    });
    const round = v => typeof v === 'number' ? +v.toFixed(4) : v;
    const table = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, round(v)]));
    if (process.argv.includes('--print')) console.log(JSON.stringify(table, null, 1));
    assert.equal(m.circleChains, 1, 'el círculo es un solo trazo');
    assert.ok(m.circleClosed && m.circleRms < 0.012 && m.circleWorst < 0.03, 'redondez ' + m.circleRms + ' / ' + m.circleWorst);
    assert.ok(Math.abs(m.circleLength - 1) < 0.03, 'longitud del círculo ' + m.circleLength);
    assert.ok(m.diagonalCovered > 0.97 && m.diagonalRms < 0.5, 'diagonal ' + m.diagonalCovered + ' / ' + m.diagonalRms);
    assert.ok(m.twoChains === 2 && m.twoClosed, 'dos objetos, dos trazos cerrados');
    assert.ok(m.gapMax < 75 && m.traceMax > 200, 'sin puente luminoso: ' + m.gapMax);
    assert.ok(m.cornerOverEdge > 1.04, 'el haz frena en la esquina y la deja más brillante ' + m.cornerOverEdge);
    assert.ok(m.noiseDrift < 0.2 && m.noiseLength < 0.03 && m.noiseStart < 1.5, 'contorno estable ' + JSON.stringify([m.noiseDrift, m.noiseLength, m.noiseStart]));
    assert.equal(m.noiseCounts[0], m.noiseCounts[1], 'mismo número de trazos con ruido');
    assert.ok(m.noiseFlicker < 1.5, 'brillo estable ' + m.noiseFlicker);
    assert.ok(m.trackError < 0.02, 'respuesta al movimiento ' + m.trackError);
    assert.ok(m.afterExit[76].max > m.idleMax + 25, 'queda fósforo justo al salir');
    // cola larga: a 0,47 s ya no hay trazo y solo queda un resto tenue; a 0,8 s, nada
    assert.ok(m.afterExit[90].chains === 0 && m.afterExit[90].max < m.idleMax + 14, 'a 0,47 s solo queda la cola tenue: ' + m.afterExit[90].max + ' vs ' + m.idleMax);
    assert.ok(m.afterExit[99].max <= m.idleMax + 2 && m.afterExit[99].chains === 0, 'el fósforo se apaga: ' + m.afterExit[99].max + ' vs ' + m.idleMax);
    // nada lechoso: el resplandor no levanta el negro lejos de los trazos (ni a 24 px de uno)
    assert.ok(Math.abs(m.twoFloor - m.emptyFloor) < 0.5 && m.nearTrace < m.emptyFloor + 1, 'el negro sigue negro: ' + JSON.stringify([m.emptyFloor, m.twoFloor, m.nearTrace]));
    if (m.gl) {
      assert.ok(Math.abs(m.lengthLaw.short - 0.5) < 0.03 && m.lengthLaw.long > 0.95, 'luz por unidad de largo: doble de largo, mitad (y arriba del codo, igual): ' + JSON.stringify(m.lengthLaw));
      assert.ok(m.corner.turn > 1.3 && m.corner.outside < 0.02, 'la esquina brilla por donde el haz frena, sin punto redondo por fuera: ' + JSON.stringify(m.corner));
      assert.ok(m.corner.overshoot > 0.2 && m.corner.overshoot < 2, 'sobreimpulso suave del amplificador (px): ' + m.corner.overshoot);
      assert.ok(m.tail.t300 > 3 * m.tail.single300 && m.tail.t800 < 1e-3, 'cola larga del fósforo (dos colas, no una exponencial): ' + JSON.stringify(m.tail));
      assert.ok(m.cross.both[0] / m.cross.both[1] > 1.15 * m.cross.single[0] / m.cross.single[1] && m.cross.both[1] >= m.cross.single[1], 'en el cruce el color vira hacia blanco: ' + JSON.stringify(m.cross));
    }
    assert.ok(m.capture.photoCorr > 0.85 && Math.abs(m.capture.photoMean - 1) < 0.15 && m.capture.videoCorr > 0.85 && Math.abs(m.capture.videoMean - 1) < 0.15, 'foto y video salen como el visor: ' + JSON.stringify(m.capture));
    assert.ok(m.fallback.mode === '2d' && m.fallback.traceMax > 200, 'sin gráfica queda el trazo de lienzo 2D: ' + JSON.stringify(m.fallback));
    assert.ok(m.stable.cup < 0.004 && m.stable.room < 0.12 && m.stable.births < 0.06, 'a 100 el trazo se queda quieto (taza, habitación, trazos que aparecen o se van): ' + JSON.stringify(m.stable));
    assert.ok(m.stable.roomLoose > m.stable.room * 1.8, 'y al bajar la estabilidad deja de anclarse: ' + JSON.stringify(m.stable));
    assert.ok(m.loose.still < 0.05 && m.loose.moving > 0.4, 'a 0, con la escena quieta, el trazo tiene vida propia: ' + JSON.stringify(m.loose));
    assert.ok(m.recognizable > 0.75, 'y la figura se sigue reconociendo: ' + m.recognizable);
    assert.deepEqual(errors, []);
    console.log('PASS · vector beam', JSON.stringify(table));
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
