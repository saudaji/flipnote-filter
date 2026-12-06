// GLITCH. Dos rutas: la de la gráfica (docs/glitch.js, la que usa la pestaña GLITCH) y la del
// procesador (_applyScrash: respaldo sin WebGL 2, y la que usan SUBIR, EDIT y el botón GLITCH de ASCII).
// Lo que tiene que seguir siendo verdad, medido:
//   EN LA GRÁFICA — fallas con la física de la señal:
//   · el negro sigue negro (Y < 0,025) con GRAIN, CHROMA, HUE, WAVE, CRUSH, ARRASTRE y DRIP a tope;
//   · CRUSH deja bloques de 8 × 8 alineados y planos; CHAOS estropea bloques de 8 × 8 enteros, y
//     el error del DC sigue hasta el final de la fila;
//   · CHISPA son pérdidas de línea: tramos horizontales con su cola, sin puntos sueltos;
//   · ARRASTRE: sin cuadro clave, lo viejo viaja con los vectores de movimiento; DRIP lo deja caer;
//   · TRAMA RGB igual que en el procesador; el audio sigue tirando cuadros y metiendo errores;
//   · cada mando cambia la imagen; todos a cero, la gráfica no hace nada (sigue la copia de siempre);
//   · en la app, la pestaña GLITCH dibuja con la gráfica y la foto sale como el visor.
//   EN EL PROCESADOR — ARRASTRE, CHISPA y TRAMA RGB tal como eran:
//   · con los tres a cero GLITCH pinta exactamente lo de siempre (con otros mandos puestos, también);
//   · TRAMA RGB a un cuarto de tono deja solo rojo, verde y azul puros y negro;
//   · CHISPA enciende crucecitas solo en lo claro y cambian a saltos;
//   · ARRASTRE corre en horizontal lo que pasa del umbral de luz, y lo oscuro no se mueve;
//   · los tres están en el panel de GLITCH y en las capas GLITCH de EDIT (las de antes cargan a cero).
//   FLIP_URL=http://127.0.0.1:8760 node tests/glitch-nuevos.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { launch, openFlip } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
// Los toques van por el DOM: así corre también con FLIP_ENGINE=webkit con la sesión del equipo bloqueada.
const tap = (page, selector) => page.evaluate(sel => document.querySelector(sel).click(), selector);

(async () => {
  const browser = await launch();
  try {
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    const { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 }, boot: false });
    await page.waitForSelector('#btnSplashOriginal');
    await tap(page, '#btnSplashOriginal');
    await page.waitForFunction(() => typeof _applyScrash === 'function' && window.FlipGlitch && vid.videoWidth > 0, null, { timeout: 15000 });
    await page.evaluate(() => {
      const W = 320, H = 240;
      window.__g = {
        W, H,
        canvas(paint) { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); paint(x); return x; },
        apply(src, p) { const dst = __g.canvas(() => {}); _applyScrash(src, dst, W, H, 1.5, null, { chroma: 0, drip: 0, neon: 0, wave: 0, crush: 0, hue: 0, grain: 0, chaos: 0, audioReact: 100, animate: false, speed: 5, ...p }); return dst.getImageData(0, 0, W, H).data; },
        same(a, b) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; },
      };
    });

    // ── 1 · A cero, lo de siempre ──
    const zero = await page.evaluate(() => {
      const room = __g.canvas(x => FlipScenes.draw(x, __g.W, __g.H, 'roomLit', 0, {}));
      const src = room.getImageData(0, 0, __g.W, __g.H).data;
      const det = { chroma: 6, neon: 40, wave: 5, crush: 20, hue: 90 };      // (mandos que no usan azar)
      return {
        copia: __g.same(__g.apply(room, { smear: 0, spark: 0, rgb: 0 }), src),
        conMandos: __g.same(__g.apply(room, { ...det, smear: 0, spark: 0, rgb: 0 }), __g.apply(room, det)),
        // la ruta de los deslizadores globales (pestaña GLITCH)
        globales: (() => { scrNeonVal = 40; scrHueVal = 90; const dst = __g.canvas(() => {}); _applyScrash(room, dst, __g.W, __g.H, 1.5, null); const a = dst.getImageData(0, 0, __g.W, __g.H).data; scrNeonVal = 0; scrHueVal = 0; return __g.same(a, __g.apply(room, { neon: 40, hue: 90 })); })(),
      };
    });
    assert.deepEqual(zero, { copia: true, conMandos: true, globales: true }, 'a cero no cambian nada: ' + JSON.stringify(zero));
    step('con los tres a cero, GLITCH pinta lo de siempre', zero);

    // ── 2 · TRAMA RGB ──
    const rgb = await page.evaluate(() => {
      const gray = v => __g.canvas(x => { x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, 0, __g.W, __g.H); });
      const count = d => { const k = { negro: 0, r: 0, g: 0, b: 0, mezcla: 0, otros: 0 }; for (let i = 0; i < d.length; i += 4) { const on = [d[i], d[i + 1], d[i + 2]].map(v => v === 255 ? 1 : v === 0 ? 0 : -1); if (on.includes(-1)) k.otros++; else { const n = on[0] + on[1] + on[2]; if (n === 0) k.negro++; else if (n > 1) k.mezcla++; else if (on[0]) k.r++; else if (on[1]) k.g++; else k.b++; } } const n = d.length / 4; for (const key in k) k[key] = +(k[key] / n).toFixed(3); return k; };
      return { cuarto: count(__g.apply(gray(64), { rgb: 100 })), medio: count(__g.apply(gray(128), { rgb: 100 })), mitad: count(__g.apply(gray(64), { rgb: 50 })) };
    });
    assert.equal(rgb.cuarto.otros, 0, 'a tope, cada canal a un bit');
    assert.equal(rgb.cuarto.mezcla, 0, 'a un cuarto de tono, ningún punto con dos canales: ' + JSON.stringify(rgb.cuarto));
    for (const c of ['r', 'g', 'b', 'negro']) assert.ok(Math.abs(rgb.cuarto[c] - 0.25) < 0.02, 'un cuarto rojo, un cuarto verde, un cuarto azul y un cuarto negro: ' + JSON.stringify(rgb.cuarto));
    assert.ok(rgb.mitad.otros > 0.9, 'a medias, mezcla con la imagen: ' + JSON.stringify(rgb.mitad));
    step('TRAMA RGB: puntos rojos, verdes y azules puros sobre negro', rgb.cuarto);

    // ── 3 · CHISPA ──
    const spark = await page.evaluate(() => {
      // mitad izquierda oscura, derecha clara
      const src = __g.canvas(x => { x.fillStyle = '#202020'; x.fillRect(0, 0, __g.W, __g.H); x.fillStyle = '#d8d8d8'; x.fillRect(__g.W / 2, 0, __g.W / 2, __g.H); });
      const base = src.getImageData(0, 0, __g.W, __g.H).data;
      const lit = d => { let l = 0, r = 0; for (let y = 0; y < __g.H; y++) for (let x = 0; x < __g.W; x++) { const i = 4 * (y * __g.W + x); if (d[i + 2] > base[i + 2] + 15) { if (x < __g.W / 2) l++; else r++; } } return [l, r]; };
      const frames = [];
      for (let i = 0; i < 9; i++) frames.push(__g.apply(src, { spark: 100 }));
      const keys = frames.map(d => { let h = 0; for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i + 2]) >>> 0; return h; });
      return { oscuroClaro: lit(frames[0]), saltos: new Set(keys).size, ceros: __g.same(__g.apply(src, { spark: 0 }), base) };
    });
    assert.equal(spark.oscuroClaro[0], 0, 'en lo oscuro, ningún destello: ' + spark.oscuroClaro);
    assert.ok(spark.oscuroClaro[1] > 60, 'en lo claro, destellos: ' + spark.oscuroClaro);
    assert.ok(spark.saltos >= 2 && spark.saltos <= 4, 'cambian a saltos (cada tres cuadros), no en cada cuadro: ' + spark.saltos);
    step('CHISPA: destellos solo en lo claro, a saltos', spark);

    // ── 4 · ARRASTRE ──
    const smear = await page.evaluate(() => {
      // fondo oscuro con puntos claros en una columna, y una franja gris (bajo el umbral) al lado
      const src = __g.canvas(x => { x.fillStyle = '#101010'; x.fillRect(0, 0, __g.W, __g.H); x.fillStyle = '#ffffff'; for (let y = 0; y < __g.H; y += 2) x.fillRect(160, y, 3, 2); x.fillStyle = '#505050'; x.fillRect(40, 0, 6, __g.H); });
      const base = src.getImageData(0, 0, __g.W, __g.H).data;
      let rows = 0, longest = 0, grayMoved = 0;
      for (let k = 0; k < 6; k++) {
        const d = __g.apply(src, { smear: 100 });
        for (let y = 0; y < __g.H; y++) {
          let run = 0;
          for (const dir of [1, -1]) { let n = 0; for (let x = dir > 0 ? 163 : 159; x >= 0 && x < __g.W; x += dir) { const i = 4 * (y * __g.W + x); if (d[i] > 60) n++; else break; } run = Math.max(run, n); }
          if (run > 4) rows++;
          longest = Math.max(longest, run);
        }
      }
      // una escena sin nada que pase del umbral (solo la franja gris): no se mueve ni un punto
      const dim = __g.canvas(x => { x.fillStyle = '#101010'; x.fillRect(0, 0, __g.W, __g.H); x.fillStyle = '#505050'; x.fillRect(40, 0, 6, __g.H); });
      const dimBase = dim.getImageData(0, 0, __g.W, __g.H).data;
      for (let k = 0; k < 6; k++) { const d = __g.apply(dim, { smear: 100 }); for (let i = 0; i < d.length; i++) if (d[i] !== dimBase[i]) grayMoved++; }
      return { filasConHebra: rows, hebraMasLarga: longest, grisMovido: grayMoved, ceros: __g.same(__g.apply(src, { smear: 0 }), base) };
    });
    assert.ok(smear.filasConHebra > 20 && smear.hebraMasLarga > 15, 'las luces se corren en hebras horizontales: ' + JSON.stringify(smear));
    assert.equal(smear.grisMovido, 0, 'lo que no pasa del umbral de luz no se mueve');
    step('ARRASTRE: hebras horizontales desde lo claro', smear);

    // ── 5 · En el panel de GLITCH y en EDIT ──
    const ui = await page.evaluate(() => {
      const el = id => document.getElementById(id);
      const out = { ids: ['scrSmear', 'scrSpark', 'scrRgb'].map(id => !!el(id)) };
      el('scrRgb').value = 70; el('scrRgb').dispatchEvent(new Event('input'));
      out.global = scrRgbVal;
      el('btnScrashReset').click();
      out.reset = [scrSmearVal, scrSparkVal, scrRgbVal];
      out.editDefault = ['smear', 'spark', 'rgb'].map(k => _editDefaultGlitchParams()[k]);
      out.editOld = ['smear', 'spark', 'rgb'].map(k => _editClampGlitchParams({ chroma: 3 })[k]);
      out.editClamp = _editClampGlitchParams({ smear: 400, spark: -3, rgb: 55 });
      return out;
    });
    assert.deepEqual(ui.ids, [true, true, true]);
    assert.equal(ui.global, 70);
    assert.deepEqual(ui.reset, [0, 0, 0], 'Reset los pone a cero');
    assert.deepEqual(ui.editDefault, [0, 0, 0]);
    assert.deepEqual(ui.editOld, [0, 0, 0], 'una capa GLITCH de antes carga con los tres a cero');
    assert.deepEqual([ui.editClamp.smear, ui.editClamp.spark, ui.editClamp.rgb], [100, 0, 55]);
    step('los tres en el panel de GLITCH y en las capas de EDIT', ui.reset);

    // ══ EN LA GRÁFICA (glitch.js) ══
    await page.evaluate(() => {
      const base = { chroma: 0, drip: 0, neon: 0, wave: 0, crush: 0, hue: 0, grain: 0, chaos: 0, smear: 0, spark: 0, rgb: 0, audioReact: 100, animate: false, speed: 5, palette: 'none' };
      window.__gl = {
        base,
        // una secuencia: paint(x, k) pinta el cuadro k; devuelve los píxeles del último (o de cada uno con «all»)
        seq(paint, p, n = 1, o = {}) {
          FlipGlitch.reset();
          const out = [];
          for (let k = 0; k < n; k++) {
            const src = __g.canvas(x => paint(x, k)), dst = __g.canvas(() => {});
            const ok = FlipGlitch.render(src.canvas, dst, __g.W, __g.H, (o.t0 || 0) + k / 30, o.audio || null, { ...base, ...p });
            if (!ok) return null;
            if (o.all || k === n - 1) out.push(dst.getImageData(0, 0, __g.W, __g.H).data);
          }
          return o.all ? out : out[0];
        },
        Y: (d, i) => (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255,
      };
    });

    // ── 6 · El negro sigue negro ──
    const black = await page.evaluate(() => {
      const { W, H } = __g;
      // negro, con un cuadro de color arriba a la izquierda y una franja gris arriba a la derecha
      const paint = x => { x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.fillStyle = '#c84a30'; x.fillRect(20, 20, 60, 60); x.fillStyle = '#9a9a9a'; x.fillRect(200, 10, 100, 40); };
      const maxY = d => { let m = 0; for (let y = 140; y < H; y++) for (let x = 200; x < W; x++) m = Math.max(m, __gl.Y(d, 4 * (y * W + x))); return +m.toFixed(4); };
      const all = { grain: 100, chroma: 50, hue: 180, wave: 30, crush: 100, smear: 100, drip: 100 };
      const out = { gpu: {}, cpu: {} };
      for (const [k, v] of [...Object.entries(all), ['todos', null]]) {
        const p = v == null ? all : { [k]: v };
        out.gpu[k] = maxY(__gl.seq(paint, p, 12));
        const src = __g.canvas(paint);
        out.cpu[k] = maxY(__g.apply(src, p));
      }
      return out;
    });
    for (const [k, v] of Object.entries(black.gpu)) assert.ok(v < 0.025, k + ': el negro sigue negro (Y < 0,025): ' + JSON.stringify(black.gpu));
    step('en la gráfica el negro sigue negro (Y máxima en la zona negra; antes, en el procesador)', black);

    // ── 7 · Bloques de 8 × 8 ──
    const blocks = await page.evaluate(() => {
      const { W, H } = __g;
      const grad = x => { const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#203050'); g.addColorStop(1, '#f0d0a0'); x.fillStyle = g; x.fillRect(0, 0, W, H); };
      const d = __gl.seq(grad, { crush: 100 }, 1);
      const std = (ox, oy) => { let sum = 0, n = 0; for (let by = oy; by + 8 <= H; by += 8) for (let bx = ox; bx + 8 <= W; bx += 8) { let m = 0, q = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = __gl.Y(d, 4 * ((by + y) * W + bx + x)) * 255; m += v; q += v * v; } m /= 64; sum += Math.sqrt(Math.max(0, q / 64 - m * m)); n++; } return +(sum / n).toFixed(3); };
      // CHAOS: qué bloques cambian (respecto a la imagen tal cual), y si lo hacen enteros
      const room = x => FlipScenes.draw(x, W, H, 'roomLit', 0, {});
      const src = __g.canvas(room).getImageData(0, 0, W, H).data;
      let changedBlocks = 0, partial = 0, rowsHit = 0, rowsToEnd = 0;
      for (const t0 of [0.2, 0.5, 0.8, 1.1]) {
        const c = __gl.seq(room, { chaos: 100 }, 1, { t0 });
        for (let by = 0; by < H / 8; by++) {
          let first = -1, last = -1;
          for (let bx = 0; bx < W / 8; bx++) {
            let n = 0;
            for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const i = 4 * ((by * 8 + y) * W + bx * 8 + x); if (Math.abs(c[i] - src[i]) + Math.abs(c[i + 1] - src[i + 1]) + Math.abs(c[i + 2] - src[i + 2]) > 18) n++; }
            if (n > 0) { if (n < 16) partial++; else { changedBlocks++; if (first < 0) first = bx; last = bx; } }
          }
          if (first >= 0) { rowsHit++; if (last === W / 8 - 1) rowsToEnd++; }
        }
      }
      return { crushPlanos: std(0, 0), crushDesalineados: std(4, 4), chaosBloques: changedBlocks, chaosParciales: partial, filasConError: rowsHit, hastaElFinal: rowsToEnd };
    });
    assert.ok(blocks.crushPlanos < 0.6 && blocks.crushDesalineados > 1.5, 'CRUSH: bloques de 8 × 8 planos y alineados a la rejilla: ' + JSON.stringify(blocks));
    assert.ok(blocks.chaosBloques > 30 && blocks.chaosParciales < blocks.chaosBloques * 0.1, 'CHAOS: estropea bloques de 8 × 8 enteros: ' + JSON.stringify(blocks));
    assert.ok(blocks.filasConError > 5 && blocks.hastaElFinal >= blocks.filasConError * 0.9, 'CHAOS: el error del DC sigue hasta el final de la fila: ' + JSON.stringify(blocks));
    step('bloques de 8 × 8: CRUSH planos y alineados, CHAOS por bloques enteros hasta el final de la fila', blocks);

    // ── 8 · CHISPA: pérdidas de línea con su cola ──
    const drop = await page.evaluate(() => {
      const { W, H } = __g;
      const runs = [];
      for (const t0 of [0.1, 0.4, 0.7, 1.0, 1.3]) {
        const d = __gl.seq(x => { x.fillStyle = '#000'; x.fillRect(0, 0, W, H); }, { spark: 100 }, 1, { t0 });
        for (let y = 0; y < H; y++) {
          let start = -1, peak = 0;
          for (let x = 0; x <= W; x++) {
            const v = x < W ? __gl.Y(d, 4 * (y * W + x)) : 0;
            if (v > 0.1) { if (start < 0) { start = x; peak = 0; } peak = Math.max(peak, v); }
            else if (start >= 0) { const end = __gl.Y(d, 4 * (y * W + x - 1)); runs.push({ len: x - start, cola: end < peak - 0.05 || x - start <= 3 }); start = -1; }
          }
        }
      }
      return { tramos: runs.length, masCorto: Math.min(...runs.map(r => r.len)), masLargo: Math.max(...runs.map(r => r.len)), conCola: +(runs.filter(r => r.cola).length / runs.length).toFixed(3) };
    });
    assert.ok(drop.tramos > 20, 'CHISPA pierde líneas: ' + JSON.stringify(drop));
    assert.ok(drop.masCorto >= 3, 'sin puntos sueltos: cada pérdida es un tramo de línea: ' + JSON.stringify(drop));
    assert.ok(drop.conCola > 0.9 && drop.masLargo > 30, 'y acaba en cola: ' + JSON.stringify(drop));
    step('CHISPA: pérdidas de línea con su cola, ningún punto suelto', drop);

    // ── 9 · ARRASTRE: lo viejo viaja con el movimiento; DRIP lo deja caer ──
    const mosh = await page.evaluate(() => {
      const { W, H } = __g;
      // un cuadrado con textura que avanza 4 puntos por cuadro; a mitad, su textura cambia de color
      // (rojo → azul, la misma figura): sin cuadro clave, lo rojo de antes sigue viajando con él
      const pattern = (x, k) => {
        x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
        const x0 = 40 + 4 * k, red = k < 10;
        for (let j = 0; j < 8; j++) for (let i = 0; i < 12; i++) {
          const v = 90 + ((Math.imul(i + 1, 73856093) ^ Math.imul(j + 1, 19349663)) >>> 0) % 160;
          x.fillStyle = red ? `rgb(${v},${v >> 3},${v >> 3})` : `rgb(${v >> 3},${v >> 3},${v})`;
          x.fillRect(x0 + i * 8, 88 + j * 8, 8, 8);
        }
      };
      const redShare = p => { const d = __gl.seq(pattern, p, 20); let r = 0, b = 0; const x0 = 40 + 4 * 19; for (let y = 96; y < 144; y++) for (let x = x0 + 8; x < x0 + 88; x++) { const i = 4 * (y * W + x); if (d[i] > d[i + 2] + 20) r++; else if (d[i + 2] > d[i] + 20) b++; } return +(r / Math.max(1, r + b)).toFixed(3); };
      // DRIP: una franja clara quieta; lo claro baja y no sale de sus columnas
      const centroid = d => { let sx = 0, sy = 0, n = 0, side = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (__gl.Y(d, 4 * (y * W + x)) > 0.5) { sx += x; sy += y; n++; if (x < 40 || x >= 280) side++; } return [sx / n, sy / n, side]; };
      const band = x => { x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.fillStyle = '#fff'; x.fillRect(40, 30, 240, 30); };
      const still = __gl.seq(band, { grain: 1 }, 1), drip = __gl.seq(band, { drip: 100 }, 16);
      const [a, b] = [centroid(still), centroid(drip)];
      return { rojoConArrastre: redShare({ smear: 100 }), rojoSin: redShare({ grain: 1 }), dripBaja: +(b[1] - a[1]).toFixed(1), dripFueraDeSusColumnas: b[2] };
    });
    assert.ok(mosh.rojoSin < 0.02, 'sin arrastre se ve la imagen de ahora: ' + JSON.stringify(mosh));
    assert.ok(mosh.rojoConArrastre > 0.6, 'ARRASTRE: lo de antes viaja con el movimiento: ' + JSON.stringify(mosh));
    assert.ok(mosh.dripBaja > 8 && mosh.dripFueraDeSusColumnas === 0, 'DRIP: lo viejo cae, sin correrse de lado: ' + JSON.stringify(mosh));
    step('ARRASTRE: lo de antes viaja con los vectores de movimiento; DRIP lo deja caer', mosh);

    // ── 10 · TRAMA RGB, el audio y cada mando ──
    const rest = await page.evaluate(() => {
      const { W, H } = __g;
      const gray = v => x => { x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, 0, W, H); };
      const d = __gl.seq(gray(64), { rgb: 100 }, 1), k = { negro: 0, r: 0, g: 0, b: 0, mezcla: 0 };
      for (let i = 0; i < d.length; i += 4) { const on = [d[i], d[i + 1], d[i + 2]].map(v => v === 255 ? 1 : 0), n = on[0] + on[1] + on[2]; if (n === 0) k.negro++; else if (n > 1) k.mezcla++; else if (on[0]) k.r++; else if (on[1]) k.g++; else k.b++; }
      for (const key in k) k[key] = +(k[key] / (d.length / 4)).toFixed(3);
      const room = x => FlipScenes.draw(x, W, H, 'roomLit', 0, {});
      const src = __g.canvas(room).getImageData(0, 0, W, H).data;
      const diff = a => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - src[i]) + Math.abs(a[i + 1] - src[i + 1]) + Math.abs(a[i + 2] - src[i + 2]) > 6) n++; return +(n / (a.length / 4)).toFixed(3); };
      const knobs = {};
      for (const [key, v] of Object.entries({ chroma: 20, drip: 60, neon: 60, wave: 12, crush: 60, hue: 120, grain: 80, chaos: 80, smear: 100, spark: 100, rgb: 60 })) {
        // (ARRASTRE y DRIP necesitan movimiento o tiempo: la mano de la escena se mueve)
        const moving = key === 'smear' || key === 'drip';
        knobs[key] = diff(__gl.seq(moving ? (x, f) => FlipScenes.draw(x, W, H, 'roomLit', f / 30, {}) : room, { [key]: v }, moving ? 12 : 1));
      }
      knobs.paleta = diff(__gl.seq(room, { palette: 'spy' }, 1));
      const zero = FlipGlitch.render(__g.canvas(room).canvas, __g.canvas(() => {}), W, H, 1, null, __gl.base);
      // audio: un golpe tira el cuadro clave y mete errores aunque los mandos estén a cero
      const real = FlipAudioReact.read;
      FlipAudioReact.read = () => ({ bass: 0, mid: 0, treble: 0, transient: 1, rms: 1 });
      let audio;
      try { audio = diff(__gl.seq((x, f) => FlipScenes.draw(x, W, H, 'roomLit', f / 30, {}), {}, 8, { audio: { rms: 1 } }) || src); } finally { FlipAudioReact.read = real; }
      return { trama: k, mandos: knobs, aCeroDibuja: zero, audio };
    });
    assert.equal(rest.trama.mezcla, 0, 'TRAMA RGB: ningún punto con dos canales: ' + JSON.stringify(rest.trama));
    for (const c of ['r', 'g', 'b', 'negro']) assert.ok(Math.abs(rest.trama[c] - 0.25) < 0.02, 'TRAMA RGB: un cuarto de cada uno: ' + JSON.stringify(rest.trama));
    for (const [key, v] of Object.entries(rest.mandos)) assert.ok(v > 0.002, key + ' cambia la imagen: ' + JSON.stringify(rest.mandos));
    assert.equal(rest.aCeroDibuja, false, 'con todo a cero la gráfica no hace nada: sigue la copia de siempre');
    assert.ok(rest.audio > 0.01, 'un golpe de audio estropea la imagen: ' + rest.audio);
    step('TRAMA RGB igual, cada mando cambia la imagen, el audio sigue mandando', rest);

    // ── 11 · Lo que cuesta un cuadro, 512 × 384 (con la gráfica esperada al final) ──
    const cost = await page.evaluate(() => {
      const W = 512, H = 384, src = document.createElement('canvas'); src.width = W; src.height = H;
      const sx = src.getContext('2d', { willReadFrequently: true }), dst = document.createElement('canvas'); dst.width = W; dst.height = H;
      const dx = dst.getContext('2d', { willReadFrequently: true });
      const p = { ...__gl.base, chroma: 35, drip: 50, neon: 60, wave: 20, crush: 30, hue: 120, grain: 40, chaos: 80, smear: 50, spark: 50 };
      const time = fn => { const t = []; for (let k = 0; k < 40; k++) { FlipScenes.draw(sx, W, H, 'roomLit', k / 30, {}); const t0 = performance.now(); fn(k); dx.getImageData(0, 0, 1, 1); t.push(performance.now() - t0); } t.sort((a, b) => a - b); return { mediana: +t[20].toFixed(2), p90: +t[36].toFixed(2) }; };
      FlipGlitch.reset();
      return { procesador: time(k => _applyScrash(sx, dx, W, H, k / 30, null, p)), grafica: time(k => FlipGlitch.render(src, dx, W, H, k / 30, null, p)) };
    });
    step('costo por cuadro, 512 × 384, preajuste CHAOS con ARRASTRE y CHISPA a 50 (ms)', cost);

    // ── 12 · En la app: la pestaña GLITCH dibuja con la gráfica; la foto sale como el visor ──
    await tap(page, '#shellModule');
    await tap(page, '#shellLauncher [data-module="scrash"]');
    await page.evaluate(() => { for (const [id, v] of Object.entries({ scrCrush: 40, scrChaos: 40, scrGrain: 30 })) { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } });
    const f0 = await page.evaluate(() => FlipGlitch.stats().frames);
    await page.waitForFunction(n => FlipGlitch.stats().frames > n + 20, f0, { timeout: 15000 });
    const app = await page.evaluate(() => ({ ...FlipGlitch.stats(), lienzo: [scrashCanvas.width, scrashCanvas.height] }));
    assert.ok(app.gpu && !app.failed, 'GLITCH en la gráfica: ' + JSON.stringify(app));
    const download = page.waitForEvent('download', { timeout: 10000 });
    const viewer = await page.evaluate(() => document.getElementById('scrashCanvas').toDataURL('image/png'));
    await tap(page, '#btnScrashSnap');
    const file = await (await download).path();
    const same = await page.evaluate(async ([jpg, png]) => {
      const load = async src => { const im = new Image(); im.src = src; await im.decode(); return im; };
      const [a, b] = await Promise.all([load('data:image/jpeg;base64,' + jpg), load(png)]);
      const read = im => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, 64, 48); return x.getImageData(0, 0, 64, 48).data; };
      const da = read(a), db = read(b); let s = 0; for (let i = 0; i < da.length; i += 4) s += Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]);
      return { tamaño: [a.width, a.height], difMedia: +(s / (da.length / 4) / 3).toFixed(1) };
    }, [fs.readFileSync(file).toString('base64'), viewer]);
    assert.deepEqual(same.tamaño, app.lienzo, 'la foto tiene el tamaño del visor');
    assert.ok(same.difMedia < 16, 'la foto es lo que se ve (la falla cambia entre la vista y el disparo): ' + JSON.stringify(same));
    step('en la app: GLITCH con la gráfica, la foto como el visor', { ...app, foto: same });

    assert.deepEqual(errors, [], 'sin errores de página');
    console.log('GLITCH NUEVOS PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
